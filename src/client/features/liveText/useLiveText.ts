import { useState, useEffect, useRef, useCallback } from 'react';
import { getSocket } from '../../services/socketClient.js';
import type { TextSnippet } from '../../../shared/socketTypes.js';

interface UseLiveTextOptions {
  sessionId?: string;
  deviceName?: string;
  isHubActive?: boolean; // True if the Live Text tab is currently visible
}

export function useLiveText({
  sessionId,
  deviceName = 'Device',
  isHubActive = false,
}: UseLiveTextOptions = {}) {
  const [scratchpad, setScratchpad] = useState<string>('');
  const [lastAuthor, setLastAuthor] = useState<string | undefined>(undefined);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | undefined>(undefined);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [snippets, setSnippets] = useState<TextSnippet[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLocalUpdateRef = useRef<boolean>(false);

  // Clear unread badge whenever the tab becomes active
  useEffect(() => {
    if (isHubActive) {
      setUnreadCount(0);
    }
  }, [isHubActive]);

  useEffect(() => {
    if (!sessionId) {
      setScratchpad('');
      setSnippets([]);
      setUnreadCount(0);
      return;
    }

    const socket = getSocket();

    const onTextInit = (payload: {
      scratchpad: string;
      scratchpadUpdatedAt?: number;
      lastAuthor?: string;
      snippets: TextSnippet[];
    }) => {
      setScratchpad(payload.scratchpad || '');
      setLastUpdatedAt(payload.scratchpadUpdatedAt);
      setLastAuthor(payload.lastAuthor);
      setSnippets(payload.snippets || []);
    };

    const onScratchpadUpdated = (payload: {
      content: string;
      senderDeviceId: string;
      senderName?: string;
      updatedAt: number;
    }) => {
      // Ignore if sent by self
      if (payload.senderDeviceId === socket.id) return;

      isLocalUpdateRef.current = true;
      setScratchpad(payload.content);
      setLastAuthor(payload.senderName);
      setLastUpdatedAt(payload.updatedAt);
      setIsSyncing(true);
      setTimeout(() => setIsSyncing(false), 500);

      // Bump unread if not currently viewing tab
      if (!isHubActive) {
        setUnreadCount((c) => c + 1);
      }
    };

    const onScratchpadCleared = (payload: { senderDeviceId: string }) => {
      if (payload.senderDeviceId === socket.id) return;
      isLocalUpdateRef.current = true;
      setScratchpad('');
      setLastUpdatedAt(Date.now());
      setLastAuthor(undefined);
    };

    const onSnippetNew = (snippet: TextSnippet) => {
      setSnippets((prev) => {
        if (prev.some((s) => s.id === snippet.id)) return prev;
        return [snippet, ...prev];
      });

      if (!isHubActive && snippet.senderDeviceId !== socket.id) {
        setUnreadCount((c) => c + 1);
      }
    };

    const onSnippetDeleted = ({ snippetId }: { snippetId: string }) => {
      setSnippets((prev) => prev.filter((s) => s.id !== snippetId));
    };

    const onSnippetsCleared = () => {
      setSnippets([]);
    };

    socket.on('text:init', onTextInit);
    socket.on('text:scratchpad:updated', onScratchpadUpdated);
    socket.on('text:scratchpad:cleared', onScratchpadCleared);
    socket.on('text:snippet:new', onSnippetNew);
    socket.on('text:snippet:deleted', onSnippetDeleted);
    socket.on('text:snippets:cleared', onSnippetsCleared);

    return () => {
      socket.off('text:init', onTextInit);
      socket.off('text:scratchpad:updated', onScratchpadUpdated);
      socket.off('text:scratchpad:cleared', onScratchpadCleared);
      socket.off('text:snippet:new', onSnippetNew);
      socket.off('text:snippet:deleted', onSnippetDeleted);
      socket.off('text:snippets:cleared', onSnippetsCleared);
    };
  }, [sessionId, isHubActive]);

  /**
   * Character-by-character scratchpad updater with ~70ms debouncing to prevent socket floods
   */
  const updateScratchpad = useCallback(
    (newContent: string) => {
      setScratchpad(newContent);
      setLastAuthor(deviceName);
      setLastUpdatedAt(Date.now());

      if (!sessionId) return;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      setIsSyncing(true);
      debounceTimerRef.current = setTimeout(() => {
        const socket = getSocket();
        socket.emit(
          'text:scratchpad:update',
          {
            sessionId,
            content: newContent,
            senderDeviceId: socket.id || '',
            senderName: deviceName,
          },
          () => {
            setIsSyncing(false);
          },
        );
      }, 70);
    },
    [sessionId, deviceName],
  );

  const clearScratchpad = useCallback(() => {
    setScratchpad('');
    setLastAuthor(undefined);
    setLastUpdatedAt(Date.now());

    if (!sessionId) return;
    const socket = getSocket();
    socket.emit('text:scratchpad:clear', {
      sessionId,
      senderDeviceId: socket.id || '',
    });
  }, [sessionId]);

  const sendSnippet = useCallback(
    async (content: string): Promise<boolean> => {
      const trimmed = content.trim();
      if (!trimmed || !sessionId) return false;

      const socket = getSocket();
      return new Promise<boolean>((resolve) => {
        socket.emit(
          'text:snippet:send',
          {
            sessionId,
            content: trimmed,
            senderDeviceId: socket.id || '',
            senderName: deviceName,
          },
          (ack) => {
            resolve(Boolean(ack && ack.success));
          },
        );
      });
    },
    [sessionId, deviceName],
  );

  const pasteAndSendSnippet = useCallback(async (): Promise<boolean> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          return await sendSnippet(text);
        }
      }
      return false;
    } catch (err) {
      console.warn('Clipboard read error:', err);
      return false;
    }
  }, [sendSnippet]);

  const deleteSnippet = useCallback(
    (snippetId: string) => {
      if (!sessionId) return;
      const socket = getSocket();
      socket.emit('text:snippet:delete', { sessionId, snippetId });
    },
    [sessionId],
  );

  const clearAllSnippets = useCallback(() => {
    if (!sessionId) return;
    const socket = getSocket();
    socket.emit('text:snippet:clear_all', { sessionId });
  }, [sessionId]);

  return {
    scratchpad,
    lastAuthor,
    lastUpdatedAt,
    isSyncing,
    snippets,
    unreadCount,
    updateScratchpad,
    clearScratchpad,
    sendSnippet,
    pasteAndSendSnippet,
    deleteSnippet,
    clearAllSnippets,
  };
}
