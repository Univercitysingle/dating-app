import React, { useEffect, useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import apiClient from '../api/apiClient';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import logger from '../utils/logger';
import { resolvePhotoUrl, resolveWorkerPhotoUrl, PLACEHOLDER_IMAGE } from '../utils/media';
import ChatMessage from '../components/ChatMessage';
import { useCallSession } from '../context/CallSessionContext';
import { database } from '../firebase';
import { ref, onChildAdded, onChildChanged, off } from 'firebase/database';
import { collectPendingDeliveryMessages, getChatPeerUidFromRoomId, getVisibleChatMessageIds } from '../utils/chat';

function Chat() {
  const [input, setInput] = useState('');
  const [error, setError] = useState(null);
  const [isUnmatching, setIsUnmatching] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [isEditingMessage, setIsEditingMessage] = useState(false);
  const [isRoomJoined, setIsRoomJoined] = useState(false);
  const [otherUser, setOtherUser] = useState(null);
  const [isTyping, setIsTyping] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [callHistory, setCallHistory] = useState([]);
  const { user } = useAuth();
  const { socket, allMessages, addMessage, removeMessage } = useSocket();
  const { chatId } = useParams();
  const { registerSession, leaveSession } = useCallSession();
  const typingTimeoutRef = useRef(null);
  const typingLastSentAtRef = useRef(0);
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const pendingScrollRestoreRef = useRef(null);
  const lastRenderedMessageIdRef = useRef(null);
  const historyPollRef = useRef(null);
  const historyCursorRef = useRef(null);
  const olderHistoryCursorRef = useRef(null);
  const initialHistoryLoadedRef = useRef(false);
  const readReceiptInFlightRef = useRef(new Set());
  const pendingDeliveryRef = useRef(new Map());
  const pendingMessageRef = useRef(null);
  const addMessageRef = useRef(addMessage);
  const confirmDialogRef = useRef(null);
  const editDialogRef = useRef(null);
  const dialogPreviousFocusRef = useRef(null);
  useEffect(() => { addMessageRef.current = addMessage; }, [addMessage]);

  // Keep keyboard and screen-reader users inside the active modal, and return
  // focus to the control that opened it when the modal closes.
  useEffect(() => {
    const dialog = confirmAction
      ? confirmDialogRef.current
      : editingMessage
        ? editDialogRef.current
        : null;
    if (!dialog) return undefined;

    const previousFocus = document.activeElement;
    dialogPreviousFocusRef.current = previousFocus;
    const getFocusable = () => Array.from(dialog.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    )).filter(element => element.getAttribute('aria-hidden') !== 'true');
    const focusable = getFocusable();
    (focusable[0] || dialog).focus();

    const handleDialogKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirmAction) setConfirmAction(null);
        else setEditingMessage(null);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      if (!items.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleDialogKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDialogKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
      dialogPreviousFocusRef.current = null;
    };
  }, [confirmAction, editingMessage]);

  useEffect(() => {
    if (!user?.uid || !chatId || !otherUser?.uid) return undefined;
    registerSession({ roomId: chatId, otherUser });
    return () => leaveSession(chatId);
  }, [chatId, user?.uid, otherUser?.uid, registerSession, leaveSession]);

  const messages = allMessages[chatId] || [];
  // Resolve the peer from persisted message identities. Splitting room IDs is
  // unsafe because Firebase UIDs may themselves contain hyphens.
  const otherUserUid = messages.find(message => message.senderUid === user?.uid)?.receiverUid ||
    messages.find(message => message.receiverUid === user?.uid)?.senderUid ||
    getChatPeerUidFromRoomId(chatId, user?.uid);
  const otherProfilePath = otherUser?.uid || otherUserUid ? `/profile/${encodeURIComponent(otherUser?.uid || otherUserUid)}` : '/profile';

  const handleUnmatch = async () => {
    const targetUid = otherUser?.uid || otherUserUid;
    if (!targetUid || isUnmatching) return;
    setIsUnmatching(true);
    try {
      await apiClient.post(`/users/unmatch/${encodeURIComponent(targetUid)}`);
      setError('You unmatched this person. This conversation has ended.');
      window.setTimeout(() => { window.location.assign('/conversations'); }, 900);
    } catch (requestError) {
      setError(requestError?.response?.data?.error || 'Could not unmatch this person. Please try again.');
      setIsUnmatching(false);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    const lastMessage = messages[messages.length - 1];
    const lastMessageId = lastMessage ? String(lastMessage._id) : null;
    if (pendingScrollRestoreRef.current && messagesContainerRef.current) {
      const container = messagesContainerRef.current;
      const previous = pendingScrollRestoreRef.current;
      container.scrollTop = previous.scrollTop + (container.scrollHeight - previous.scrollHeight);
      pendingScrollRestoreRef.current = null;
    } else if (lastMessageId && lastMessageId !== lastRenderedMessageIdRef.current) {
      scrollToBottom();
    }
    lastRenderedMessageIdRef.current = lastMessageId;
  }, [messages]);

  useEffect(() => {
    // MongoDB remains authoritative. Fetch the latest page once, then request
    // only messages newer than the last persisted (timestamp, ObjectId) cursor.
    let cancelled = false;
    let syncInProgress = false;
    historyCursorRef.current = null;
    olderHistoryCursorRef.current = null;
    initialHistoryLoadedRef.current = false;
    pendingDeliveryRef.current.clear();

    const syncHistory = async () => {
      if (cancelled || syncInProgress) return;
      syncInProgress = true;
      try {
        const cursor = historyCursorRef.current;
        const query = cursor
          ? `?limit=100&after=${encodeURIComponent(cursor.timestamp)}&afterId=${encodeURIComponent(cursor.id)}`
          : '?limit=50';
        const result = await apiClient.get(`/chat/history/${encodeURIComponent(chatId)}${query}`);
        if (cancelled || !Array.isArray(result?.messages)) return;

        const fetched = result.messages;
        if (!initialHistoryLoadedRef.current) {
          const oldest = fetched.find(message =>
            message._id && /^[a-fA-F0-9]{24}$/.test(String(message._id))
          );
          olderHistoryCursorRef.current = oldest ? {
            timestamp: new Date(oldest.timestamp).toISOString(),
            id: String(oldest._id),
          } : null;
          setHasOlderMessages(fetched.length === 50 && Boolean(olderHistoryCursorRef.current));
          initialHistoryLoadedRef.current = true;
        }
        fetched.forEach(message => addMessageRef.current(message));

        const persisted = fetched.filter(message =>
          message._id && /^[a-fA-F0-9]{24}$/.test(String(message._id))
        );
        if (persisted.length) {
          const latest = persisted[persisted.length - 1];
          historyCursorRef.current = {
            timestamp: new Date(latest.timestamp).toISOString(),
            id: String(latest._id),
          };
        }

        // Delivery means the recipient's authenticated client has retrieved
        // the persisted message. Read is handled separately by visibility.
        // Keep failed delivery receipts queued independently of the history
        // cursor. A successful history sync must not make a failed receipt
        // disappear from future retry attempts.
        const awaitingDelivery = collectPendingDeliveryMessages(
          fetched,
          pendingDeliveryRef.current,
          user.uid
        );
        for (let index = 0; index < awaitingDelivery.length; index += 100) {
          const batch = awaitingDelivery.slice(index, index + 100);
          try {
            await apiClient.post('/chat/delivered', {
              roomId: chatId,
              messageIds: batch.map(message => String(message._id)),
            });
            batch.forEach(message => pendingDeliveryRef.current.delete(String(message._id)));
            if (!cancelled) batch.forEach(message =>
              addMessageRef.current({ ...message, status: 'delivered' })
            );
          } catch (deliveryError) {
            // Leave the batch in pendingDeliveryRef so the next sync retries it.
            logger.debug('Message delivery receipt deferred:', deliveryError?.status || 'network error');
          }
        }
      } catch (historyError) {
        if (!cancelled) logger.debug('Chat history sync unavailable:', historyError?.status || 'network error');
      } finally {
        syncInProgress = false;
      }
    };

    const pollHistory = () => {
      if (document.visibilityState === 'visible') syncHistory();
    };
    if (user?.uid && chatId) {
      syncHistory();
      historyPollRef.current = window.setInterval(pollHistory, 30000);
      document.addEventListener('visibilitychange', pollHistory);
    }
    return () => {
      cancelled = true;
      if (historyPollRef.current) window.clearInterval(historyPollRef.current);
      document.removeEventListener('visibilitychange', pollHistory);
      historyPollRef.current = null;
    };
  }, [chatId, user?.uid]);

  useEffect(() => {
    // Only mark incoming messages as read after their message row is actually
    // visible in the active, foreground conversation.
    const container = messagesContainerRef.current;
    if (!container || !user?.uid || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(async entries => {
      if (document.visibilityState !== 'visible') return;
      // IntersectionObserver fires an initial callback for any intersecting
      // element, even below the configured threshold. Enforce the 60% rule
      // explicitly so partially visible messages are not marked as read.
      const visibleIds = getVisibleChatMessageIds(entries, 0.6);
      const visibleUnread = messages.filter(message =>
        visibleIds.includes(String(message._id)) &&
        message.receiverUid === user.uid &&
        message.status !== 'read' &&
        !readReceiptInFlightRef.current.has(String(message._id))
      );
      for (let index = 0; index < visibleUnread.length; index += 100) {
        const batch = visibleUnread.slice(index, index + 100);
        const ids = batch.map(message => String(message._id));
        ids.forEach(id => readReceiptInFlightRef.current.add(id));
        try {
          await apiClient.post('/chat/read', { roomId: chatId, messageIds: ids });
          batch.forEach(message => addMessageRef.current({ ...message, status: 'read' }));
        } catch (readError) {
          ids.forEach(id => readReceiptInFlightRef.current.delete(id));
          logger.debug('Message read receipt deferred:', readError?.status || 'network error');
        }
      }
    }, { root: container, threshold: 0.6 });

    container.querySelectorAll('[data-chat-message-id]').forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [chatId, user?.uid, messages]);

  useEffect(() => {
    let cancelled = false;
    let requestInFlight = false;
    const refreshCallHistory = async () => {
      if (cancelled || requestInFlight) return;
      requestInFlight = true;
      try {
        const result = await apiClient.get('/calls/history', { params: { roomId: chatId } });
        if (!cancelled && Array.isArray(result?.calls)) setCallHistory(result.calls);
      } catch (historyError) {
        if (!cancelled) logger.debug('Call history refresh unavailable:', historyError?.status || 'network error');
      } finally {
        requestInFlight = false;
      }
    };
    const pollCallHistory = () => {
      if (document.visibilityState === 'visible') refreshCallHistory();
    };
    if (user?.uid && chatId) {
      refreshCallHistory();
      const interval = window.setInterval(pollCallHistory, 60000);
      document.addEventListener('visibilitychange', pollCallHistory);
      return () => {
        cancelled = true;
        window.clearInterval(interval);
        document.removeEventListener('visibilitychange', pollCallHistory);
      };
    }
    return () => { cancelled = true; };
  }, [chatId, user?.uid]);

  useEffect(() => () => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (chatId) apiClient.post('/chat/typing', { roomId: chatId, isTyping: false }).catch(() => {});
  }, [chatId]);

  useEffect(() => {
    let cancelled = false;
    let requestInFlight = false;
    const refreshTyping = async () => {
      if (cancelled || requestInFlight) return;
      requestInFlight = true;
      try {
        const result = await apiClient.get('/chat/typing', { params: { roomId: chatId } });
        if (!cancelled) setIsTyping(Boolean(result?.isTyping));
      } catch (_) {
        if (!cancelled) setIsTyping(false);
      } finally {
        requestInFlight = false;
      }
    };
    const pollTyping = () => {
      if (document.visibilityState === 'visible') refreshTyping();
    };
    if (user?.uid && chatId) {
      refreshTyping();
      const interval = window.setInterval(pollTyping, 5000);
      document.addEventListener('visibilitychange', pollTyping);
      return () => {
        cancelled = true;
        window.clearInterval(interval);
        document.removeEventListener('visibilitychange', pollTyping);
      };
    }
    return () => { cancelled = true; };
  }, [chatId, user?.uid]);

  useEffect(() => {
    // Socket.IO Room Joining
    if (socket) {
      socket.emit('joinRoom', chatId, (ack) => {
        if (ack && ack.status === 'ok') {
          setIsRoomJoined(true);
          logger.info(`Successfully joined room via Socket.IO: ${chatId}`);
        }
      });
    }

    // Firebase Realtime Database Listener for Realtime Serverless Messages
    let chatRef;
    if (process.env.REACT_APP_ENABLE_FIREBASE_REALTIME_SYNC === 'true' && database && chatId) {
      try {
        chatRef = ref(database, `chats/${chatId}`);
        const mergeRealtimeMessage = (snapshot) => {
          const msg = snapshot.val();
          if (!msg || typeof msg !== 'object') return;
          // Child changes carry edits, soft deletions and receipt updates.
          // Merge the complete persisted shape so both participants see the
          // same state without waiting for the next history poll.
          addMessage({
            _id: msg._id || snapshot.key,
            roomId: chatId,
            senderUid: msg.senderUid,
            receiverUid: msg.receiverUid,
            messageContent: msg.messageContent,
            timestamp: msg.timestamp,
            ...(typeof msg.status === 'string' ? { status: msg.status } : {}),
            ...(msg.deliveredAt ? { deliveredAt: msg.deliveredAt } : {}),
            ...(msg.readAt ? { readAt: msg.readAt } : {}),
            ...(msg.editedAt ? { editedAt: msg.editedAt } : {}),
            ...(msg.editedByUid ? { editedByUid: msg.editedByUid } : {}),
            ...(msg.deletedAt ? { deletedAt: msg.deletedAt } : {}),
            ...(msg.deletedByUid ? { deletedByUid: msg.deletedByUid } : {}),
          });
        };
        onChildAdded(chatRef, mergeRealtimeMessage);
        onChildChanged(chatRef, mergeRealtimeMessage);
        setIsRoomJoined(true);
      } catch (fbErr) {
        logger.warn('Firebase RTDB listener error:', fbErr);
      }
    }

    const fetchOtherUser = async () => {
      try {
        const data = await apiClient.get(`/users/${otherUserUid}`);
        setOtherUser(data);
        setIsRoomJoined(true); // Allow sending once recipient is known
      } catch (err) {
        setError('Could not load user details.');
      }
    };

    if (otherUserUid) {
      fetchOtherUser();
    }

    return () => {
      if (chatRef) {
        try {
          off(chatRef);
        } catch (e) {
          // Ignored
        }
      }
    };
  }, [socket, chatId, user?.uid, otherUserUid]);

  const loadOlderMessages = async () => {
    if (isLoadingOlder || !hasOlderMessages) return;
    const cursor = olderHistoryCursorRef.current;
    if (!cursor) {
      setHasOlderMessages(false);
      return;
    }
    const container = messagesContainerRef.current;
    if (container) {
      pendingScrollRestoreRef.current = {
        scrollTop: container.scrollTop,
        scrollHeight: container.scrollHeight,
      };
    }
    setIsLoadingOlder(true);
    try {
      const result = await apiClient.get(
        `/chat/history/${encodeURIComponent(chatId)}?limit=50&before=${encodeURIComponent(cursor.timestamp)}&beforeId=${encodeURIComponent(cursor.id)}`
      );
      const olderMessages = Array.isArray(result?.messages) ? result.messages : [];
      olderMessages.forEach(message => addMessageRef.current(message));
      const oldest = olderMessages.find(message =>
        message._id && /^[a-fA-F0-9]{24}$/.test(String(message._id))
      );
      olderHistoryCursorRef.current = oldest ? {
        timestamp: new Date(oldest.timestamp).toISOString(),
        id: String(oldest._id),
      } : null;
      setHasOlderMessages(olderMessages.length === 50 && Boolean(olderHistoryCursorRef.current));
      if (!olderMessages.length) pendingScrollRestoreRef.current = null;
    } catch (historyError) {
      pendingScrollRestoreRef.current = null;
      setError('Older messages could not be loaded. Please try again.');
    } finally {
      setIsLoadingOlder(false);
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim() || isSending) return;

    const receiverUid = otherUser?.uid;
    if (!receiverUid) {
      setError("Could not determine the recipient of the message.");
      return;
    }

    const messageContent = input.trim();
    // Keep the same idempotency key when the user retries the same text after
    // a timeout or lost response. A changed draft receives a fresh key.
    const pending = pendingMessageRef.current;
    const clientMessageId = pending?.messageContent === messageContent
      ? pending.clientMessageId
      : (window.crypto?.randomUUID?.() ||
        `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`.replace(/[xy]/g, character => {
          const random = Math.floor(Math.random() * 16);
          return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
        }));
    pendingMessageRef.current = { clientMessageId, messageContent };
    const tempId = `temp_${clientMessageId}`;
    const message = {
      _id: tempId,
      clientMessageId,
      roomId: chatId,
      senderUid: user.uid,
      receiverUid: receiverUid,
      messageContent: messageContent,
      timestamp: new Date().toISOString(),
      status: 'sending',
    };

    // Stop the live typing signal as the message is submitted.
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = null;
    typingLastSentAtRef.current = 0;
    if (socket?.connected) socket.emit('stopTyping', { roomId: chatId, receiverUid });
    apiClient.post('/chat/typing', { roomId: chatId, isTyping: false }).catch(() => {});

    // Optimistically update UI
    addMessage(message);
    setInput('');
    setError(null);
    setIsSending(true);

    // MongoDB through the Worker API is the authoritative message store.
    // Socket.IO is disabled in the Cloudflare serverless deployment and must
    // never be treated as proof that a message was persisted.
    try {
      const savedMessage = await apiClient.post('/chat/send', {
        roomId: chatId,
        messageContent,
        receiverUid,
        clientMessageId,
      });
      if (!savedMessage || !savedMessage._id) {
        throw new Error('The chat service did not confirm message persistence.');
      }
      pendingMessageRef.current = null;
      addMessage({
        ...savedMessage,
        _id: String(savedMessage._id),
        roomId: savedMessage.roomId || chatId,
        status: savedMessage.status || 'sent',
      });
    } catch (sendErr) {
      logger.error('Failed to persist chat message:', sendErr);
      removeMessage(chatId, tempId);
      setInput(messageContent);
      setError('Message could not be sent. Your text has been restored. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleEditMessage = async (message) => {
    if (!message?._id || !/^[a-fA-F0-9]{24}$/.test(String(message._id)) || message.deletedAt) return;
    setEditingMessage(message);
    setEditDraft(message.messageContent || '');
  };

  const handleDeleteMessage = async (message) => {
    if (!message?._id || !/^[a-fA-F0-9]{24}$/.test(String(message._id)) || message.deletedAt) return;
    setConfirmAction({
      title: 'Delete this message?',
      description: 'The conversation will show a deleted-message placeholder. This action cannot be undone.',
      confirmLabel: 'Delete message',
      destructive: true,
      onConfirm: async () => {
        try {
      const result = await apiClient.delete('/chat/messages/' + encodeURIComponent(message._id));
      const deletedMessage = result?.message;
      addMessage({
        ...message,
        ...(deletedMessage && typeof deletedMessage === 'object' ? deletedMessage : {}),
        _id: String(deletedMessage?._id || message._id),
        roomId: chatId,
        messageContent: 'This message was deleted.',
        deletedAt: deletedMessage?.deletedAt || new Date().toISOString(),
      });
          setError(null);
        } catch (requestError) {
          setError(requestError?.data?.error || requestError?.message || 'Could not delete this message.');
        }
      },
    });
  };

  const submitEditMessage = async (event) => {
    event.preventDefault();
    const message = editingMessage;
    const nextContent = editDraft.trim();
    if (!message || !nextContent || nextContent === message.messageContent || isEditingMessage) return;
    setIsEditingMessage(true);
    try {
      const updated = await apiClient.patch('/chat/messages/' + encodeURIComponent(message._id), { messageContent: nextContent });
      addMessage({ ...message, ...updated, _id: String(updated._id || message._id), roomId: chatId });
      setEditingMessage(null);
      setEditDraft('');
      setError(null);
    } catch (requestError) {
      setError(requestError?.data?.error || requestError?.message || 'Could not edit this message.');
    } finally {
      setIsEditingMessage(false);
    }
  };

  const requestUnmatch = () => setConfirmAction({
    title: 'Unmatch this person?',
    description: 'You will no longer be able to message each other. This does not block them.',
    confirmLabel: 'Unmatch',
    destructive: true,
    onConfirm: handleUnmatch,
  });

  const handleInputChange = (e) => {
    const value = e.target.value;
    setInput(value);
    if (!otherUser?.uid) return;

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (value.trim()) {
      const now = Date.now();
      if (!typingLastSentAtRef.current || now - typingLastSentAtRef.current > 5000) {
        if (socket?.connected) socket.emit('typing', { roomId: chatId, receiverUid: otherUser.uid });
        apiClient.post('/chat/typing', { roomId: chatId, isTyping: true }).catch(() => {});
        typingLastSentAtRef.current = now;
      }
      typingTimeoutRef.current = setTimeout(() => {
        if (socket?.connected) socket.emit('stopTyping', { roomId: chatId, receiverUid: otherUser.uid });
        apiClient.post('/chat/typing', { roomId: chatId, isTyping: false }).catch(() => {});
        typingLastSentAtRef.current = 0;
        typingTimeoutRef.current = null;
      }, 2500);
    } else {
      if (socket?.connected) socket.emit('stopTyping', { roomId: chatId, receiverUid: otherUser.uid });
      apiClient.post('/chat/typing', { roomId: chatId, isTyping: false }).catch(() => {});
      typingLastSentAtRef.current = 0;
      typingTimeoutRef.current = null;
    }
  };

  if (!user) {
    return <p className="p-4">Please log in to chat.</p>;
  }

  return (
    <div className="chat-shell chat-whatsapp-shell flex flex-col">
      <header className="chat-header chat-whatsapp-header flex flex-shrink-0 items-center justify-between gap-3 px-3 sm:px-5">
        <Link to="/conversations" aria-label="Back to conversations" className="chat-back-link flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-lg transition" title="All conversations">
          <span aria-hidden="true">←</span>
        </Link>
        <Link to={otherProfilePath} className="chat-participant-link flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left" aria-label={`View ${otherUser?.name || 'chat participant'}'s profile`}>
          <div aria-hidden="true" className="flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-pink-100 text-base font-bold text-pink-700 ring-1 ring-pink-100">
            {(() => {
              const firstPhoto = otherUser?.photos?.[0];
              const photoValue = typeof firstPhoto === 'string' ? firstPhoto : firstPhoto?.url;
              return photoValue
                ? <img src={resolvePhotoUrl(photoValue)} alt="" className="h-full w-full object-cover" onError={(event) => { const image = event.currentTarget; const fallback = resolveWorkerPhotoUrl(photoValue); if (fallback && image.src !== fallback) { image.src = fallback; return; } image.src = PLACEHOLDER_IMAGE; }} />
                : (otherUser?.name || '?').trim().charAt(0).toUpperCase();
            })()}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-gray-900">{otherUser?.name || 'Conversation'}</h2>
            <p className="chat-participant-status text-xs">{otherUser ? 'Your conversation' : 'Profile details loading'}</p>
          </div>
        </Link>
        <div className="flex flex-shrink-0 items-center gap-2">
          <button type="button" onClick={requestUnmatch} disabled={!otherUserUid && !otherUser?.uid || isUnmatching} className="rounded-full border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950" title="End this match without blocking">{isUnmatching ? 'Ending…' : 'Unmatch'}</button>
          <div id={`chat-call-actions-${chatId}`} className="chat-header-actions flex flex-shrink-0 items-center gap-1.5" aria-label="Voice and video call actions" />
        </div>
      </header>
      {error && <div className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800" role="alert">{error}</div>}

      <main ref={messagesContainerRef} className="chat-messages chat-wallpaper flex-grow overflow-y-auto px-3 py-5 sm:px-6">
        <div className="chat-message-stack mx-auto flex max-w-3xl flex-col gap-3">
          {hasOlderMessages && (
            <div className="flex justify-center pb-2">
              <button
                type="button"
                onClick={loadOlderMessages}
                disabled={isLoadingOlder}
                className="rounded-full border border-gray-200 bg-white/90 px-4 py-2 text-xs font-semibold text-gray-600 shadow-sm transition hover:bg-white disabled:cursor-wait disabled:opacity-60"
              >
                {isLoadingOlder ? 'Loading older messages…' : 'Load older messages'}
              </button>
            </div>
          )}
          {[...messages, ...callHistory.map(call => ({
            _id: `call-${call._id}`,
            messageType: 'call',
            call,
            senderUid: call.callerUid,
            receiverUid: call.receiverUid,
            timestamp: call.createdAt || call.updatedAt,
          }))].sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()).map((msg) => (
            <div
              key={msg._id}
              data-chat-message-id={msg.messageType === 'call' ? undefined : String(msg._id)}
            >
              <ChatMessage
                message={msg}
                currentUser={user}
                otherUser={otherUser}
                onEdit={handleEditMessage}
                onDelete={handleDeleteMessage}
              />
            </div>
          ))}
        </div>
        <div ref={messagesEndRef} />
        {isTyping && (
          <div className="chat-typing-indicator flex items-center gap-1.5" role="status" aria-label="The other person is typing">
            <span /><span /><span />
          </div>
        )}
      </main>

      {confirmAction && (
        <div className="chat-dialog-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setConfirmAction(null);
        }}>
          <section ref={confirmDialogRef} tabIndex={-1} className="chat-action-dialog" role="alertdialog" aria-modal="true" aria-labelledby="chat-confirm-title" aria-describedby="chat-confirm-description">
            <h2 id="chat-confirm-title">{confirmAction.title}</h2>
            <p id="chat-confirm-description">{confirmAction.description}</p>
            <div className="chat-dialog-actions">
              <button type="button" className="chat-dialog-cancel" onClick={() => setConfirmAction(null)}>Cancel</button>
              <button type="button" className={confirmAction.destructive ? 'chat-dialog-confirm chat-dialog-danger' : 'chat-dialog-confirm'} onClick={async () => {
                const action = confirmAction;
                setConfirmAction(null);
                await action.onConfirm();
              }}>{confirmAction.confirmLabel}</button>
            </div>
          </section>
        </div>
      )}
      {editingMessage && (
        <div className="chat-dialog-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !isEditingMessage) setEditingMessage(null);
        }}>
          <form ref={editDialogRef} tabIndex={-1} className="chat-action-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-edit-title" onSubmit={submitEditMessage}>
            <h2 id="chat-edit-title">Edit message</h2>
            <label className="chat-edit-label" htmlFor="chat-edit-message">Message</label>
            <textarea id="chat-edit-message" className="chat-edit-textarea" rows="4" maxLength="5000" value={editDraft} onChange={(event) => setEditDraft(event.target.value)} autoFocus />
            <div className="chat-dialog-actions">
              <button type="button" className="chat-dialog-cancel" onClick={() => setEditingMessage(null)} disabled={isEditingMessage}>Cancel</button>
              <button type="submit" className="chat-dialog-confirm" disabled={isEditingMessage || !editDraft.trim() || editDraft.trim() === editingMessage.messageContent}>{isEditingMessage ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        </div>
      )}

      <footer className="chat-composer chat-whatsapp-composer flex-shrink-0">
        <form onSubmit={sendMessage} className="chat-composer-form mx-auto flex w-full max-w-3xl items-center gap-2 sm:gap-3">
          <span className="chat-composer-mark" aria-hidden="true">♡</span>
          <input
            value={input}
            onChange={handleInputChange}
            className="chat-message-input flex-grow"
            placeholder={!isRoomJoined ? "Connecting to chat…" : isSending ? "Sending message…" : "Write a message…"}
            aria-label="Message"
            aria-describedby="chat-message-limit"
            maxLength={5000}
            autoComplete="off"
            disabled={!isRoomJoined || isSending}
          />
          <button
            type="submit"
            className="chat-send-button flex-shrink-0 disabled:cursor-not-allowed"
            disabled={!isRoomJoined || !input.trim() || isSending}
            aria-label={isSending ? 'Sending message' : 'Send message'}
            title={isSending ? 'Sending…' : 'Send message'}
          >
            {isSending ? <span className="chat-send-spinner" aria-hidden="true" /> : <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m21 3-7.2 18-3.7-7.1L3 10.2 21 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M10.1 13.9 15 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>}
          </button>
          <span id="chat-message-limit" className="sr-only">Messages can contain up to 5,000 characters.</span>
        </form>
      </footer>
    </div>
  );
}

export default Chat;