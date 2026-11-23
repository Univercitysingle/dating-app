import { collectPendingDeliveryMessages, getChatPeerUidFromRoomId, getVisibleChatMessageIds, mapRealtimeChatMessage } from './chat';

const entry = (id, ratio, isIntersecting = true) => ({
  isIntersecting,
  intersectionRatio: ratio,
  target: {
    getAttribute: name => name === 'data-chat-message-id' ? id : null,
  },
});

describe('getVisibleChatMessageIds', () => {
  test('only returns valid message IDs at or above the visibility threshold', () => {
    expect(getVisibleChatMessageIds([
      entry('6729a0000000000000000001', 0.59),
      entry('6729a0000000000000000002', 0.6),
      entry('6729a0000000000000000003', 0.95),
    ])).toEqual([
      '6729a0000000000000000002',
      '6729a0000000000000000003',
    ]);
  });

  test('ignores non-intersecting entries and malformed message IDs', () => {
    expect(getVisibleChatMessageIds([
      entry('6729a0000000000000000001', 1, false),
      entry('not-an-object-id', 1),
      entry(null, 1),
    ])).toEqual([]);
  });

  test('clamps a supplied threshold and safely handles invalid entries', () => {
    expect(getVisibleChatMessageIds([
      entry('6729a0000000000000000001', 0.5),
      null,
    ], 2)).toEqual([]);
    expect(getVisibleChatMessageIds(null)).toEqual([]);
  });
});

describe('collectPendingDeliveryMessages', () => {
  const message = (id, status = 'sent') => ({
    _id: id,
    receiverUid: 'recipient-uid',
    status,
  });

  test('retains failed receipts for retry when a later history page is empty', () => {
    const pending = new Map();
    const first = message('6729a0000000000000000001');

    expect(collectPendingDeliveryMessages([first], pending, 'recipient-uid')).toEqual([first]);
    expect(collectPendingDeliveryMessages([], pending, 'recipient-uid')).toEqual([first]);
  });

  test('removes a queued receipt when persisted status advances', () => {
    const pending = new Map();
    const first = message('6729a0000000000000000001');

    collectPendingDeliveryMessages([first], pending, 'recipient-uid');
    expect(collectPendingDeliveryMessages([
      message('6729a0000000000000000001', 'delivered'),
    ], pending, 'recipient-uid')).toEqual([]);
    expect(pending.size).toBe(0);
  });

  test('ignores other recipients and invalid message identifiers', () => {
    const pending = new Map();
    expect(collectPendingDeliveryMessages([
      message('invalid-id'),
      { ...message('6729a0000000000000000002'), receiverUid: 'someone-else' },
    ], pending, 'recipient-uid')).toEqual([]);
    expect(pending.size).toBe(0);
  });
});


describe('getChatPeerUidFromRoomId', () => {
  test('resolves a peer when the authenticated UID is at either room boundary', () => {
    expect(getChatPeerUidFromRoomId('alice-bob', 'alice')).toBe('bob');
    expect(getChatPeerUidFromRoomId('alice-bob', 'bob')).toBe('alice');
  });

  test('handles hyphens inside either participant UID without splitting ambiguously', () => {
    expect(getChatPeerUidFromRoomId('user-with-hyphens-peer-id', 'user-with-hyphens')).toBe('peer-id');
    expect(getChatPeerUidFromRoomId('peer-id-user-with-hyphens', 'user-with-hyphens')).toBe('peer-id');
  });

  test('rejects unrelated, empty, self, and oversized room identities', () => {
    expect(getChatPeerUidFromRoomId('alice-bob', 'charlie')).toBeNull();
    expect(getChatPeerUidFromRoomId('alice-alice', 'alice')).toBeNull();
    expect(getChatPeerUidFromRoomId('alice-', 'alice')).toBeNull();
    expect(getChatPeerUidFromRoomId('x'.repeat(261), 'alice')).toBeNull();
    expect(getChatPeerUidFromRoomId(null, 'alice')).toBeNull();
  });
});

describe('mapRealtimeChatMessage', () => {
  const base = {
    _id: '6729a0000000000000000001',
    senderUid: 'sender',
    receiverUid: 'recipient',
    messageContent: 'Updated message',
    timestamp: '2026-11-23T10:00:00.000Z',
    status: 'read',
    deliveredAt: '2026-11-23T10:01:00.000Z',
    readAt: '2026-11-23T10:02:00.000Z',
    editedAt: '2026-11-23T10:03:00.000Z',
    editedByUid: 'sender',
    deletedAt: '2026-11-23T10:04:00.000Z',
    deletedByUid: 'sender',
  };

  test('maps the complete persisted message state for child-added and child-changed events', () => {
    const mapped = mapRealtimeChatMessage({ key: base._id, val: () => base }, 'sender-recipient');
    expect(mapped).toEqual({ ...base, roomId: 'sender-recipient' });
  });

  test('uses the Firebase child key when the record omits its message ID', () => {
    const { _id, ...withoutId } = base;
    expect(mapRealtimeChatMessage({ key: _id, val: () => withoutId }, 'sender-recipient')._id).toBe(_id);
  });

  test('rejects malformed or incomplete Firebase records', () => {
    const { _id, ...withoutId } = base;
    expect(mapRealtimeChatMessage({ key: 'bad-id', val: () => withoutId }, 'sender-recipient')).toBeNull();
    expect(mapRealtimeChatMessage({ key: base._id, val: () => null }, 'sender-recipient')).toBeNull();
  });
});

describe('mergeChatMessageRevision', () => {
  test('does not let an older Firebase snapshot overwrite a newer edit', async () => {
    const { mergeChatMessageRevision } = await import('./chat');
    const current = {
      _id: '6729a0000000000000000001',
      messageContent: 'latest edit',
      updatedAt: '2026-11-23T10:05:00.000Z',
      status: 'read',
      readAt: '2026-11-23T10:04:00.000Z',
    };
    const stale = {
      _id: current._id,
      messageContent: 'old content',
      updatedAt: '2026-11-23T10:02:00.000Z',
      status: 'delivered',
    };
    expect(mergeChatMessageRevision(current, stale)).toMatchObject({
      messageContent: 'latest edit',
      status: 'read',
      readAt: current.readAt,
    });
  });

  test('accepts a newer deletion revision while retaining monotonic receipts', async () => {
    const { mergeChatMessageRevision } = await import('./chat');
    const current = {
      messageContent: 'message',
      updatedAt: '2026-11-23T10:02:00.000Z',
      status: 'delivered',
      deliveredAt: '2026-11-23T10:01:00.000Z',
    };
    const deleted = {
      messageContent: 'This message was deleted.',
      deletedAt: '2026-11-23T10:03:00.000Z',
      updatedAt: '2026-11-23T10:03:00.000Z',
      status: 'read',
      readAt: '2026-11-23T10:04:00.000Z',
    };
    expect(mergeChatMessageRevision(current, deleted)).toMatchObject({
      messageContent: 'This message was deleted.',
      deletedAt: deleted.deletedAt,
      status: 'read',
      deliveredAt: current.deliveredAt,
      readAt: deleted.readAt,
    });
  });
});
