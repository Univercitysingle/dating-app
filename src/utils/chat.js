const MESSAGE_ID_PATTERN = /^[a-fA-F0-9]{24}$/;

export const getVisibleChatMessageIds = (entries, minimumRatio = 0.6) => {
  const threshold = Number.isFinite(minimumRatio)
    ? Math.min(1, Math.max(0, minimumRatio))
    : 0.6;

  return (Array.isArray(entries) ? entries : [])
    .filter(entry =>
      entry?.isIntersecting === true &&
      Number(entry.intersectionRatio) >= threshold
    )
    .map(entry => entry.target?.getAttribute?.('data-chat-message-id'))
    .filter(id => typeof id === 'string' && MESSAGE_ID_PATTERN.test(id));
};

export const collectPendingDeliveryMessages = (fetchedMessages, pendingMessages, receiverUid) => {
  if (!(pendingMessages instanceof Map) || typeof receiverUid !== 'string' || !receiverUid) {
    return [];
  }

  (Array.isArray(fetchedMessages) ? fetchedMessages : []).forEach(message => {
    const id = String(message?._id || '');
    if (!/^[a-fA-F0-9]{24}$/.test(id) || message?.receiverUid !== receiverUid) return;

    if (message.status === 'sent') {
      pendingMessages.set(id, message);
    } else {
      // A later persisted status supersedes any locally queued receipt.
      pendingMessages.delete(id);
    }
  });

  return Array.from(pendingMessages.values());
};


/**
 * Resolve the other participant from a room ID when the authenticated UID is
 * known. Anchoring the exact UID at either edge avoids unsafe hyphen splitting.
 */
export const getChatPeerUidFromRoomId = (roomId, currentUid) => {
  if (typeof roomId !== 'string' || typeof currentUid !== 'string' ||
      !currentUid || roomId.length > 260 || roomId.length < currentUid.length + 2) {
    return null;
  }

  const prefix = `${currentUid}-`;
  const suffix = `-${currentUid}`;
  let peerUid = null;
  if (roomId.startsWith(prefix)) peerUid = roomId.slice(prefix.length);
  else if (roomId.endsWith(suffix)) peerUid = roomId.slice(0, -suffix.length);

  if (!peerUid || peerUid === currentUid || peerUid.length > 128) return null;
  return peerUid;
};

export const mapRealtimeChatMessage = (snapshot, roomId) => {
  const message = snapshot?.val?.();
  const id = message?._id || snapshot?.key;
  if (!message || typeof message !== 'object' || Array.isArray(message) ||
      typeof id !== 'string' || !MESSAGE_ID_PATTERN.test(id) ||
      typeof roomId !== 'string' || !roomId ||
      typeof message.senderUid !== 'string' || !message.senderUid ||
      typeof message.receiverUid !== 'string' || !message.receiverUid ||
      typeof message.messageContent !== 'string') {
    return null;
  }

  return {
    _id: id,
    roomId,
    senderUid: message.senderUid,
    receiverUid: message.receiverUid,
    messageContent: message.messageContent,
    timestamp: message.timestamp,
    ...(message.updatedAt ? { updatedAt: message.updatedAt } : {}),
    ...(typeof message.status === 'string' ? { status: message.status } : {}),
    ...(message.deliveredAt ? { deliveredAt: message.deliveredAt } : {}),
    ...(message.readAt ? { readAt: message.readAt } : {}),
    ...(message.editedAt ? { editedAt: message.editedAt } : {}),
    ...(message.editedByUid ? { editedByUid: message.editedByUid } : {}),
    ...(message.deletedAt ? { deletedAt: message.deletedAt } : {}),
    ...(message.deletedByUid ? { deletedByUid: message.deletedByUid } : {}),
  };
};

export const mergeChatMessageRevision = (existing, incoming) => {
  if (!existing) return incoming;
  if (!incoming) return existing;
  const revisionTime = message => {
    const value = message.updatedAt || message.editedAt || message.deletedAt || message.timestamp;
    const parsed = value ? Date.parse(value) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const incomingIsNewer = revisionTime(incoming) >= revisionTime(existing);
  const merged = incomingIsNewer
    ? { ...existing, ...incoming }
    : { ...incoming, ...existing };
  const statusRank = { sent: 1, delivered: 2, read: 3 };
  merged.status = (statusRank[incoming.status] || 0) > (statusRank[existing.status] || 0)
    ? incoming.status : existing.status;
  merged.deliveredAt = existing.deliveredAt || incoming.deliveredAt;
  merged.readAt = existing.readAt || incoming.readAt;
  return merged;
};
