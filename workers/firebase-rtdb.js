import { Buffer } from "node:buffer";
import { createPrivateKey, createSign } from "node:crypto";

function resolveServiceAccount(env = {}) {
  let account = null;
  const establishedValue = String(env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  const jsonValue = String(env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  const base64Value = String(env.FIREBASE_CREDENTIALS_BASE64 || "").trim();

  // Preserve compatibility with the established Cloudflare Worker secret name.
  // All credential sources still pass the same project, email and RSA key checks below.
  if (establishedValue) {
    try { account = JSON.parse(establishedValue); } catch { account = null; }
  }
  if (!account && jsonValue) {
    try { account = JSON.parse(jsonValue); } catch { account = null; }
  }
  if (!account && base64Value && base64Value.length <= 32768 && /^[A-Za-z0-9+/]+={0,2}$/.test(base64Value)) {
    try { account = JSON.parse(Buffer.from(base64Value, "base64").toString("utf8")); } catch { account = null; }
  }
  if (!account && typeof env.FIREBASE_CLIENT_EMAIL === "string" &&
      typeof env.FIREBASE_PRIVATE_KEY === "string" && env.FIREBASE_PROJECT_ID) {
    account = {
      client_email: env.FIREBASE_CLIENT_EMAIL,
      private_key: env.FIREBASE_PRIVATE_KEY,
      project_id: env.FIREBASE_PROJECT_ID
    };
  }

  if (
    !account ||
    typeof account !== "object" ||
    Array.isArray(account) ||
    typeof account.client_email !== "string" ||
    !account.client_email.trim() ||
    typeof account.private_key !== "string" ||
    !normalizePrivateKey(account.private_key).includes("PRIVATE KEY") ||
    typeof account.project_id !== "string" ||
    account.project_id !== env.FIREBASE_PROJECT_ID
  ) {
    return null;
  }

  try {
    if (createPrivateKey(normalizePrivateKey(account.private_key)).asymmetricKeyType !== "rsa") return null;
  } catch {
    return null;
  }
  return { ...account, private_key: normalizePrivateKey(account.private_key) };
}

export function getFirebaseRtdbConfigurationStatus(env) {
  if (!resolveServiceAccount(env)) return "service_account_missing_or_invalid";
  try {
    const configured = String(env.FIREBASE_DATABASE_URL ||
      (env.FIREBASE_PROJECT_ID ? "https://" + env.FIREBASE_PROJECT_ID + "-default-rtdb.firebaseio.com" : ""));
    const parsed = new URL(configured);
    const host = parsed.hostname.toLowerCase();
    const validHost = host === "firebaseio.com" || host.endsWith(".firebaseio.com") ||
      host === "firebasedatabase.app" || host.endsWith(".firebasedatabase.app");
    const validUrl = parsed.protocol === "https:" && validHost && !parsed.username && !parsed.password &&
      !parsed.search && !parsed.hash && (parsed.pathname === "/" || parsed.pathname === "");
    return validUrl ? "configured" : "database_url_invalid";
  } catch {
    return "database_url_invalid";
  }
}

export function isFirebaseRtdbConfigured(env) {
  return getFirebaseRtdbConfigurationStatus(env) === "configured";
}

const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const FIREBASE_DATABASE_SCOPE = "https://www.googleapis.com/auth/firebase.database";

function normalizePrivateKey(value) {
  return String(value || "")
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\n")
    .replace(/\r\n/g, "\n")
    .trim();
}
const tokenCache = new Map();

function base64UrlJson(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function getServiceAccount(env) {
  const account = resolveServiceAccount(env);
  if (!account) throw new Error("Firebase service account configuration is invalid");
  return account;
}

async function getFirebaseAdminAccessToken(env, fetchImpl = fetch) {
  const account = getServiceAccount(env);
  const cacheKey = account.client_email + ":" + account.project_id;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;

  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64UrlJson({ alg: "RS256", typ: "JWT" }) + "." +
    base64UrlJson({
      iss: account.client_email,
      scope: FIREBASE_DATABASE_SCOPE,
      aud: TOKEN_ENDPOINT,
      iat: now,
      exp: now + 3600
    });
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = unsigned + "." + signer.sign(normalizePrivateKey(account.private_key), "base64url");
  const response = await fetchImpl(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  if (!response.ok) throw new Error("Firebase admin token request failed");
  const payload = await response.json();
  if (typeof payload.access_token !== "string" || !payload.access_token) {
    throw new Error("Firebase admin token response was invalid");
  }
  const expiresIn = Number(payload.expires_in) || 3600;
  tokenCache.set(cacheKey, {
    token: payload.access_token,
    expiresAt: Date.now() + Math.min(expiresIn, 3600) * 1000
  });
  return payload.access_token;
}

function getDatabaseBaseUrl(env) {
  const configured = String(env.FIREBASE_DATABASE_URL ||
    (env.FIREBASE_PROJECT_ID ? "https://" + env.FIREBASE_PROJECT_ID + "-default-rtdb.firebaseio.com" : ""));
  let parsed;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error("Firebase Realtime Database URL is not configured");
  }
  const host = parsed.hostname.toLowerCase();
  const validHost = host === "firebaseio.com" || host.endsWith(".firebaseio.com") ||
    host === "firebasedatabase.app" || host.endsWith(".firebasedatabase.app");
  if (parsed.protocol !== "https:" || !validHost || parsed.username || parsed.password ||
      parsed.search || parsed.hash || (parsed.pathname !== "/" && parsed.pathname !== "")) {
    throw new Error("Firebase Realtime Database URL is invalid");
  }
  return parsed.origin;
}

async function authenticatedDatabaseRequest(env, path, method, body, fetchImpl = fetch) {
  const baseUrl = getDatabaseBaseUrl(env);
  const accessToken = await getFirebaseAdminAccessToken(env, fetchImpl);
  const url = baseUrl + path + ".json";
  const response = await fetchImpl(url, {
    method,
    headers: { "content-type": "application/json", authorization: "Bearer " + accessToken },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  if (!response.ok) throw new Error("Firebase Realtime Database update failed");
  return true;
}

export async function syncChatMessageToRtdb(env, message, fetchImpl = fetch) {
  if (!message || typeof message.roomId !== "string" || typeof message._id !== "string" ||
      typeof message.senderUid !== "string" || typeof message.receiverUid !== "string" ||
      typeof message.messageContent !== "string") {
    throw new Error("Invalid chat message sync");
  }
  const key = encodeURIComponent(message._id);
  return authenticatedDatabaseRequest(env, "/chats/" + encodeURIComponent(message.roomId) + "/" + key, "PUT", {
    _id: message._id,
    roomId: message.roomId,
    senderUid: message.senderUid,
    receiverUid: message.receiverUid,
    messageContent: message.messageContent,
    timestamp: message.timestamp instanceof Date ? message.timestamp.toISOString() : message.timestamp,
    ...(message.updatedAt ? { updatedAt: message.updatedAt instanceof Date ? message.updatedAt.toISOString() : message.updatedAt } : {}),
    ...(typeof message.status === "string" ? { status: message.status } : {}),
    ...(message.deliveredAt ? { deliveredAt: message.deliveredAt instanceof Date ? message.deliveredAt.toISOString() : message.deliveredAt } : {}),
    ...(message.readAt ? { readAt: message.readAt instanceof Date ? message.readAt.toISOString() : message.readAt } : {}),
    ...(message.editedAt ? { editedAt: message.editedAt instanceof Date ? message.editedAt.toISOString() : message.editedAt } : {}),
    ...(message.editedByUid ? { editedByUid: message.editedByUid } : {}),
    ...(message.deletedAt ? { deletedAt: message.deletedAt instanceof Date ? message.deletedAt.toISOString() : message.deletedAt } : {}),
    ...(message.deletedByUid ? { deletedByUid: message.deletedByUid } : {})
  }, fetchImpl);
}

export async function syncChatMessageStatusToRtdb(env, roomId, messageIds, status, fetchImpl = fetch) {
  if (typeof roomId !== "string" || roomId.length < 3 || roomId.length > 260 ||
      !Array.isArray(messageIds) || messageIds.length > 100 ||
      messageIds.some(id => typeof id !== "string" || !/^[a-fA-F0-9]{24}$/.test(id)) ||
      !["delivered", "read"].includes(status)) {
    throw new Error("Invalid chat message status sync");
  }
  const timestamp = new Date().toISOString();
  const patch = status === "read"
    ? { status, deliveredAt: timestamp, readAt: timestamp }
    : { status, deliveredAt: timestamp };
  const results = await Promise.all(messageIds.map(async id => {
    const path = "/chats/" + encodeURIComponent(roomId) + "/" + encodeURIComponent(id);
    // PATCH creates a missing RTDB node. Do not create partial message records
    // from receipt metadata when the canonical message has not been mirrored.
    const existing = await readAuthenticatedDatabaseValue(env, path, fetchImpl);
    if (!existing || typeof existing !== "object" || Array.isArray(existing)) return false;
    // Receipt state is monotonic. A delayed delivery request must never
    // downgrade a message that has already been marked read in Realtime DB.
    if (status === "delivered" && (existing.status === "read" || existing.readAt)) return true;
    await authenticatedDatabaseRequest(env, path, "PATCH", patch, fetchImpl);
    return true;
  }));
  return { synced: results.filter(Boolean).length, skipped: results.length - results.filter(Boolean).length, status };
}

export async function syncChatRoomMembership(env, roomId, participantUids, active, fetchImpl = fetch) {
  if (typeof roomId !== "string" || roomId.length < 3 || roomId.length > 260 ||
      !Array.isArray(participantUids) || participantUids.length !== 2 ||
      participantUids.some(uid => typeof uid !== "string" || !uid || uid.length > 128) ||
      participantUids[0] === participantUids[1] || typeof active !== "boolean") {
    throw new Error("Invalid chat membership update");
  }
  const encodedRoomId = encodeURIComponent(roomId);
  if (active) {
    // Publish the inverse index first. The membership grant is last so a
    // partially failed index update cannot leave an unrevokable room grant.
    for (const uid of participantUids) {
      await authenticatedDatabaseRequest(
        env, "/chatUserRooms/" + encodeURIComponent(uid) + "/" + encodedRoomId,
        "PUT", true, fetchImpl
      );
    }
    await authenticatedDatabaseRequest(
      env, "/chatParticipants/" + encodedRoomId, "PUT",
      Object.fromEntries(participantUids.map(uid => [uid, true])), fetchImpl
    );
  } else {
    // Remove the actual read grant first, then clean up both inverse indexes.
    await authenticatedDatabaseRequest(
      env, "/chatParticipants/" + encodedRoomId, "DELETE", undefined, fetchImpl
    );
    for (const uid of participantUids) {
      await authenticatedDatabaseRequest(
        env, "/chatUserRooms/" + encodeURIComponent(uid) + "/" + encodedRoomId,
        "DELETE", undefined, fetchImpl
      );
    }
  }
  return true;
}

async function readAuthenticatedDatabaseValue(env, path, fetchImpl = fetch) {
  const baseUrl = getDatabaseBaseUrl(env);
  const accessToken = await getFirebaseAdminAccessToken(env, fetchImpl);
  const response = await fetchImpl(baseUrl + path + ".json", {
    method: "GET",
    headers: { authorization: "Bearer " + accessToken }
  });
  if (!response.ok) throw new Error("Firebase Realtime Database read failed");
  return response.json();
}

/**
 * Revoke every indexed chat room for a user. The inverse index is written
 * alongside chatParticipants by syncChatRoomMembership, making this bounded
 * by the user's own conversation count rather than a database-wide scan.
 * The operation is idempotent and removes stale per-user index entries too.
 */
export async function revokeAllChatMembershipsForUser(env, uid, fetchImpl = fetch, additionalRoomIds = []) {
  if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
    throw new Error("Invalid chat membership user");
  }
  const encodedUid = encodeURIComponent(uid);
  const roomIndex = await readAuthenticatedDatabaseValue(
    env, "/chatUserRooms/" + encodedUid, fetchImpl
  );
  if (!Array.isArray(additionalRoomIds) || additionalRoomIds.some(roomId =>
    typeof roomId !== "string" || !roomId || roomId.length > 260
  )) {
    throw new Error("Invalid additional chat room index");
  }
  const indexedRoomIds = roomIndex && typeof roomIndex === "object" && !Array.isArray(roomIndex)
    ? Object.keys(roomIndex).filter(roomId => roomIndex[roomId] === true)
    : [];
  const roomIds = [...new Set([...indexedRoomIds, ...additionalRoomIds])];
  if (!roomIds.length) return { revoked: 0 };

  let revoked = 0;
  for (const roomId of roomIds) {
    if (!roomId || roomId.length > 260) continue;
    const encodedRoomId = encodeURIComponent(roomId);
    const participants = await readAuthenticatedDatabaseValue(
      env, "/chatParticipants/" + encodedRoomId, fetchImpl
    );
    const participantUids = participants && typeof participants === "object" && !Array.isArray(participants)
      ? Object.keys(participants).filter(participantUid =>
          participants[participantUid] === true && /^[A-Za-z0-9_-]{1,128}$/.test(participantUid)
        )
      : [uid];
    await authenticatedDatabaseRequest(
      env, "/chatParticipants/" + encodedRoomId, "DELETE", undefined, fetchImpl
    );
    for (const participantUid of new Set([...participantUids, uid])) {
      await authenticatedDatabaseRequest(
        env,
        "/chatUserRooms/" + encodeURIComponent(participantUid) + "/" + encodedRoomId,
        "DELETE", undefined, fetchImpl
      );
    }
    revoked += 1;
  }
  return { revoked };
}
