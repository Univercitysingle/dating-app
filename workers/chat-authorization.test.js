import test from "node:test";
import assert from "node:assert/strict";
import { MongoDBConnection } from "./mongodb-connection.js";

test("chat delivery and read receipts constrain updates to the authenticated recipient", async () => {
  const calls = [];
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "chatmessages") return {
        async findOne() { return { senderUid: "alice", receiverUid: "bob" }; },
        async updateMany(filter, update) {
          calls.push({ filter, update });
          return { modifiedCount: 1 };
        },
        find() { return { toArray: async () => [{ _id: "abcdef0123456789abcdef01" }] }; }
      };
      if (name === "users") return { async findOne() { return { blocked: [] }; } };
      if (name === "matches") return { async findOne() { return null; } };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const messageId = "abcdef0123456789abcdef01";
  const delivered = await connection.markChatDelivered("bob", {
    roomId: "alice-bob",
    messageIds: [messageId]
  });
  const read = await connection.markChatRead("bob", {
    roomId: "alice-bob",
    messageIds: [messageId]
  });

  assert.equal(delivered.status, 200);
  assert.equal(read.status, 200);
  assert.equal(delivered.body.realtimeSyncQueued, false);
  assert.equal(read.body.realtimeSyncQueued, false);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].filter.receiverUid, "bob");
  assert.equal(calls[0].filter.roomId, "alice-bob");
  assert.equal(calls[0].filter.status, "sent");
  assert.equal(calls[1].filter.receiverUid, "bob");
  assert.deepEqual(calls[1].filter.status, { $in: ["sent", "delivered"] });
  assert.equal(calls[0].filter._id.$in.length, 1);
  assert.equal(calls[1].filter._id.$in.length, 1);
  assert.equal(calls[0].update.$set.status, "delivered");
  assert.ok(calls[0].update.$set.deliveredAt instanceof Date);
  assert.equal(calls[1].update.$set.status, "read");
  assert.ok(calls[1].update.$set.deliveredAt instanceof Date);
  assert.ok(calls[1].update.$set.readAt instanceof Date);
});

test("opaque chat room IDs are authorized by persisted participant membership, not UID substrings", async () => {
  const roomId = "4algfrbMzreXjpUg07ISRiJe8iI2-dTC31uC4gLbbDz1OS9uIET2I1K52";
  const conversation = { senderUid: "alice", receiverUid: "bob" };
  const calls = [];
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "chatmessages") return {
        async findOne(filter) {
          calls.push({ collection: name, filter });
          return filter.roomId === roomId ? conversation : null;
        },
        async updateMany(filter) {
          calls.push({ collection: name, filter });
          return { modifiedCount: 1 };
        },
        find() { return { toArray: async () => [{ _id: "abcdef0123456789abcdef01" }] }; }
      };
      if (name === "users") return {
        async findOne(filter) {
          calls.push({ collection: name, filter });
          return { uid: filter.uid, blocked: [] };
        }
      };
      if (name === "matches") return { async findOne() { return null; } };
      if (name === "chatTyping") return {
        async findOne(filter) { calls.push({ collection: name, filter }); return null; },
        async updateOne(filter, update, options) { calls.push({ collection: name, filter, update, options }); return { matchedCount: 1, modifiedCount: 1 }; }
      };
      assert.fail("Unexpected collection " + name);
    }
  });

  const typingRead = await connection.getTypingStatus("alice", roomId);
  const typingWrite = await connection.updateTypingStatus("alice", { roomId, isTyping: true });
  const delivered = await connection.markChatDelivered("bob", { roomId, messageIds: ["abcdef0123456789abcdef01"] });
  const read = await connection.markChatRead("bob", { roomId, messageIds: ["abcdef0123456789abcdef01"] });

  assert.equal(typingRead.status, 200);
  assert.equal(typingRead.body.isTyping, false);
  assert.equal(typingWrite.status, 200);
  assert.equal(delivered.status, 200);
  assert.equal(read.status, 200);
  assert.ok(calls.some(call => call.collection === "chatmessages" && call.filter.roomId === roomId));
  assert.ok(calls.some(call => call.collection === "chatTyping" && call.filter.roomId === roomId));
  assert.ok(calls.some(call => call.collection === "chatmessages" && call.filter.receiverUid === "bob"));
});


test("calls are denied after a participant blocks the other participant", async () => {
  const usersByUid = {
    alice: { uid: "alice", blocked: ["bob"] },
    bob: { uid: "bob", blocked: [] }
  };
  const db = {
    collection(name) {
      if (name === "users") return { async findOne({ uid }) { return usersByUid[uid] || null; } };
      if (name === "matches") return { async findOne() { return { status: "matched" }; } };
      if (name === "chatmessages") return {};
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = new MongoDBConnection({}, {});
  assert.equal(await connection.isCallPairUnavailable(db, "alice", "bob"), true);
});

test("calls are denied after either participant blocks the other participant", async () => {
  const usersByUid = {
    alice: { uid: "alice", blocked: [] },
    bob: { uid: "bob", blocked: ["alice"] }
  };
  const db = {
    collection(name) {
      if (name === "users") return { async findOne({ uid }) { return usersByUid[uid] || null; } };
      if (name === "matches") return { async findOne() { return { status: "matched" }; } };
      if (name === "chatmessages") return {};
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = new MongoDBConnection({}, {});
  assert.equal(await connection.isCallPairUnavailable(db, "alice", "bob"), true);
});

test("calls are denied when a persisted match has been unmatched", async () => {
  const usersByUid = {
    alice: { uid: "alice", blocked: [] },
    bob: { uid: "bob", blocked: [] }
  };
  const db = {
    collection(name) {
      if (name === "users") return { async findOne({ uid }) { return usersByUid[uid] || null; } };
      if (name === "matches") return { async findOne() { return { status: "unmatched" }; } };
      if (name === "chatmessages") return {};
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = new MongoDBConnection({}, {});
  assert.equal(await connection.isCallPairUnavailable(db, "alice", "bob"), true);
});

test("call creation rejects an unmatched pair before creating a call session", async () => {
  const usersByUid = {
    alice: { uid: "alice", blocked: [], accountStatus: "active" },
    bob: { uid: "bob", blocked: [], accountStatus: "active" }
  };
  let callSessionAccessed = false;
  const db = {
    collection(name) {
      if (name === "users") return { async findOne({ uid }) { return usersByUid[uid] || null; } };
      if (name === "matches") return { async findOne() { return { status: "unmatched" }; } };
      if (name === "chatmessages") return {};
      if (name === "callSessions") {
        callSessionAccessed = true;
        return { async findOne() { return null; }, async insertOne() { assert.fail("Must not create a call"); } };
      }
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => db;

  const result = await connection.createCall("alice", {
    roomId: "alice-bob",
    receiverUid: "bob",
    type: "audio",
    offer: { type: "offer", sdp: "valid-offer" }
  });

  assert.equal(result.status, 403);
  assert.equal(callSessionAccessed, false);
});


test("chat and calling are denied when either account is suspended or deletion-pending", async () => {
  const usersByUid = {
    alice: { uid: "alice", blocked: [], accountStatus: "active" },
    bob: { uid: "bob", blocked: [], accountStatus: "temporarily_suspended", suspendedUntil: new Date(Date.now() + 60_000) }
  };
  const db = {
    collection(name) {
      if (name === "users") return { async findOne({ uid }) { return usersByUid[uid] || null; } };
      if (name === "matches") return { async findOne() { return { status: "matched" }; } };
      if (name === "chatmessages") return {};
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = new MongoDBConnection({}, {});
  assert.equal(await connection.isCallPairUnavailable(db, "alice", "bob"), true);

  usersByUid.bob = { uid: "bob", blocked: [], accountStatus: "active", deletionRequestedAt: new Date() };
  assert.equal(await connection.isCallPairUnavailable(db, "alice", "bob"), true);
});


test("chat history is denied before message access for a suspended account", async () => {
  let messageCollectionAccessed = false;
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne({ uid }) {
          assert.equal(uid, "alice");
          return { uid: "alice", accountStatus: "permanently_banned" };
        }
      };
      if (name === "chatmessages") {
        messageCollectionAccessed = true;
        assert.fail("Suspended account must be rejected before reading chat messages");
      }
      assert.fail("Unexpected collection: " + name);
    }
  });

  const result = await connection.getChatHistory("alice", "alice-bob");

  assert.equal(result.status, 403);
  assert.equal(messageCollectionAccessed, false);
});


test("call creation supports opaque chat room IDs using persisted room membership", async () => {
  const roomId = "4algfrbMzreXjpUg07ISRiJe8iI2-dTC31uC4gLbbDz1OS9uIET2I1K52";
  const usersByUid = {
    alice: { uid: "alice", blocked: [], accountStatus: "active" },
    bob: { uid: "bob", blocked: [], accountStatus: "active" }
  };
  let insertedCall = null;
  const db = {
    collection(name) {
      if (name === "users") return { async findOne({ uid }) { return usersByUid[uid] || null; } };
      if (name === "matches") return { async findOne() { return { status: "matched" }; } };
      if (name === "chatmessages") return {
        async findOne(filter) {
          assert.equal(filter.roomId, roomId);
          return { senderUid: "alice", receiverUid: "bob" };
        }
      };
      if (name === "callSessions") return {
        async findOne() { return null; },
        async insertOne(call) { insertedCall = call; return { insertedId: "call-id" }; }
      };
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => db;

  const result = await connection.createCall("alice", {
    roomId, receiverUid: "bob", type: "video",
    offer: { type: "offer", sdp: "valid-offer" }
  });

  assert.equal(result.status, 201);
  assert.equal(result.body.roomId, roomId);
  assert.equal(result.body.receiverUid, "bob");
  assert.equal(result.body.type, "video");
  assert.equal(String(result.body._id), "call-id");
  assert.equal(insertedCall.roomId, roomId);
});

test("call creation rejects a receiver who is not a participant in the supplied room", async () => {
  const roomId = "opaque-room-id-for-alice-and-charlie";
  const usersByUid = {
    alice: { uid: "alice", blocked: [], accountStatus: "active" },
    bob: { uid: "bob", blocked: [], accountStatus: "active" }
  };
  let insertAttempted = false;
  const db = {
    collection(name) {
      if (name === "users") return { async findOne({ uid }) { return usersByUid[uid] || null; } };
      if (name === "matches") return { async findOne() { return { status: "matched" }; } };
      if (name === "chatmessages") return {
        async findOne() { return { senderUid: "alice", receiverUid: "charlie" }; }
      };
      if (name === "callSessions") return {
        async findOne() { return null; },
        async insertOne() { insertAttempted = true; }
      };
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => db;

  const result = await connection.createCall("alice", {
    roomId, receiverUid: "bob", type: "audio",
    offer: { type: "offer", sdp: "valid-offer" }
  });

  assert.equal(result.status, 403);
  assert.equal(insertAttempted, false);
});

test("call history supports opaque chat room IDs and remains participant-scoped", async () => {
  const roomId = "4algfrbMzreXjpUg07ISRiJe8iI2-dTC31uC4gLbbDz1OS9uIET2I1K52";
  const call = {
    _id: "call-id", roomId, callerUid: "alice", receiverUid: "bob",
    type: "video", status: "ended", offer: { sdp: "private-offer" },
    answer: { sdp: "private-answer" }, signals: [{ candidate: "private-candidate" }]
  };
  const db = {
    collection(name) {
      if (name === "callSessions") return {
        async updateMany() { return { modifiedCount: 0 }; },
        find(filter) {
          assert.equal(filter.roomId, roomId);
          assert.deepEqual(filter.$or, [{ callerUid: "alice" }, { receiverUid: "alice" }]);
          return {
            sort() { return this; },
            limit() { return this; },
            async toArray() { return [call]; }
          };
        }
      };
      if (name === "users") return {
        async findOne({ uid }) { return { uid, blocked: [], accountStatus: "active" }; }
      };
      if (name === "matches") return { async findOne() { return { status: "matched" }; } };
      if (name === "chatmessages") return { async findOne() { return null; } };
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => db;

  const result = await connection.getCallHistory("alice", roomId);

  assert.equal(result.status, 200);
  assert.equal(result.body.calls.length, 1);
  assert.equal(result.body.calls[0].roomId, roomId);
  assert.equal("offer" in result.body.calls[0], false);
  assert.equal("answer" in result.body.calls[0], false);
  assert.equal("signals" in result.body.calls[0], false);
});

test("chat message edit and delete reject attempts by a non-sender without writing audit records", async () => {
  const messageId = "abcdef0123456789abcdef01";
  const auditEvents = [];
  const message = {
    _id: messageId,
    roomId: "alice-bob",
    senderUid: "alice",
    receiverUid: "bob",
    messageContent: "private message",
    timestamp: new Date()
  };
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne({ uid }) {
          return { uid, role: "user", accountStatus: "active" };
        }
      };
      if (name === "chatmessages") return {
        async findOne() { return message; },
        async updateOne() { assert.fail("Unauthorized message mutation must not run"); }
      };
      if (name === "auditlogs") return {
        async insertOne(event) { auditEvents.push(event); }
      };
      if (name === "matches") return { async findOne() { return { status: "matched" }; } };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const edited = await connection.updateChatMessage("bob", messageId, {
    messageContent: "tampered message"
  });
  const deleted = await connection.deleteChatMessage("bob", messageId);

  assert.equal(edited.status, 403);
  assert.equal(deleted.status, 403);
  assert.equal(auditEvents.length, 0);
});

test("chat message edit and delete enforce their time windows for the original sender", async () => {
  const messageId = "abcdef0123456789abcdef01";
  const message = {
    _id: messageId,
    roomId: "alice-bob",
    senderUid: "alice",
    receiverUid: "bob",
    messageContent: "old message",
    timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000)
  };
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne() { return { uid: "alice", role: "user", accountStatus: "active" }; }
      };
      if (name === "chatmessages") return {
        async findOne() { return message; },
        async updateOne() { assert.fail("Expired message mutation must not run"); }
      };
      if (name === "auditlogs") return {
        async insertOne() { assert.fail("Expired message mutation must not be audited as successful"); }
      };
      if (name === "matches") return { async findOne() { return null; } };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const edited = await connection.updateChatMessage("alice", messageId, {
    messageContent: "edited too late"
  });
  const deleted = await connection.deleteChatMessage("alice", messageId);

  assert.equal(edited.status, 403);
  assert.match(edited.body.error, /15 minutes/);
  assert.equal(deleted.status, 403);
  assert.match(deleted.body.error, /one hour/);
});


test("chat message mutations reject stale concurrent updates and remove their provisional audit entry", async () => {
  const messageId = "abcdef0123456789abcdef01";
  const originalUpdatedAt = new Date("2026-11-23T10:00:00.000Z");
  const auditEvents = [];
  const auditDeletes = [];
  const mutationFilters = [];
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne() { return { uid: "moderator", role: "admin", accountStatus: "active" }; }
      };
      if (name === "chatmessages") return {
        async findOne() {
          return {
            _id: messageId, roomId: "alice-bob", senderUid: "alice", receiverUid: "bob",
            messageContent: "original", timestamp: new Date(), updatedAt: originalUpdatedAt
          };
        },
        async updateOne(filter) {
          mutationFilters.push(filter);
          return { matchedCount: 0 };
        }
      };
      if (name === "auditlogs") return {
        async insertOne(event) {
          auditEvents.push(event);
          return { insertedId: "provisional-audit-" + auditEvents.length };
        },
        async deleteOne(filter) { auditDeletes.push(filter); return { deletedCount: 1 }; }
      };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const edited = await connection.updateChatMessage("moderator", messageId, { messageContent: "new content" });
  const deleted = await connection.deleteChatMessage("moderator", messageId);

  assert.equal(edited.status, 409);
  assert.equal(deleted.status, 409);
  assert.equal(mutationFilters.length, 2);
  assert.equal(mutationFilters[0].updatedAt, originalUpdatedAt);
  assert.equal(mutationFilters[1].updatedAt, originalUpdatedAt);
  assert.equal(auditEvents.length, 2);
  assert.deepEqual(auditDeletes, [
    { _id: "provisional-audit-1" },
    { _id: "provisional-audit-2" }
  ]);
});

test("a newly matched pair can load an empty chat history before its first message", async () => {
  const observedQueries = [];
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne({ uid }) {
          return { uid, role: "user", blocked: [], accountStatus: "active" };
        }
      };
      if (name === "matches") return {
        async findOne() { return { status: "matched" }; }
      };
      if (name === "chatmessages") return {
        async findOne() { return null; },
        find(query) {
          observedQueries.push(query);
          return {
            sort() { return this; },
            skip() { return this; },
            limit() { return this; },
            maxTimeMS() { return this; },
            async toArray() { return []; }
          };
        }
      };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const result = await connection.getChatHistory("alice", "alice-bob");

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.messages, []);
  assert.deepEqual(observedQueries[0].$or, [
    { senderUid: "alice", receiverUid: "bob" },
    { senderUid: "bob", receiverUid: "alice" }
  ]);
});

test("an empty chat history cannot be opened for a non-match or an unmatched pair", async () => {
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne({ uid }) {
          return { uid, role: "user", blocked: [], accountStatus: "active" };
        }
      };
      if (name === "matches") return {
        async findOne() { return { status: "unmatched" }; }
      };
      if (name === "chatmessages") return {
        async findOne() { return null; },
        find() { assert.fail("Unauthorized empty chat must not query message history"); }
      };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const result = await connection.getChatHistory("alice", "alice-bob");

  assert.equal(result.status, 403);
});


test("newly matched participants can start voice and video calls before their first message", async () => {
  for (const type of ["audio", "video"]) {
    let insertedCall = null;
    const connection = new MongoDBConnection({}, {});
    connection.getClient = async () => ({});
    connection.getDatabase = () => ({
      collection(name) {
        if (name === "users") return {
          async findOne({ uid }) {
            return { uid, blocked: [], accountStatus: "active" };
          }
        };
        if (name === "matches") return {
          async findOne() { return { status: "matched" }; }
        };
        if (name === "chatmessages") return {
          async findOne() { return null; }
        };
        if (name === "callSessions") return {
          async findOne() { return null; },
          async insertOne(call) {
            insertedCall = call;
            return { insertedId: type + "-call-id" };
          }
        };
        assert.fail("Unexpected collection: " + name);
      }
    });

    const result = await connection.createCall("alice", {
      roomId: "alice-bob",
      receiverUid: "bob",
      type,
      offer: { type: "offer", sdp: "valid-offer" }
    });

    assert.equal(result.status, 201);
    assert.equal(result.body.type, type);
    assert.equal(result.body.receiverUid, "bob");
    assert.equal(insertedCall.roomId, "alice-bob");
  }
});

test("a room ID alone cannot authorize a call without an active match or persisted conversation", async () => {
  let callInsertAttempted = false;
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne({ uid }) {
          return { uid, blocked: [], accountStatus: "active" };
        }
      };
      if (name === "matches") return {
        async findOne() { return null; }
      };
      if (name === "chatmessages") return {
        async findOne() { return null; }
      };
      if (name === "callSessions") return {
        async findOne() { return null; },
        async insertOne() { callInsertAttempted = true; }
      };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const result = await connection.createCall("alice", {
    roomId: "alice-bob",
    receiverUid: "bob",
    type: "audio",
    offer: { type: "offer", sdp: "valid-offer" }
  });

  assert.equal(result.status, 403);
  assert.equal(callInsertAttempted, false);
});
