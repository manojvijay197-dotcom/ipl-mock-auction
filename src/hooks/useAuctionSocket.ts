import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FranchiseCode,
  RoomStateSnapshot,
  WsClientMessage,
  WsServerMessage,
} from '@shared/types';

export type SocketConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface UseAuctionSocketOptions {
  roomCode: string;
  enabled: boolean;
  onSnapshot: (snapshot: RoomStateSnapshot) => void;
  onBidResult?: (msg: { accepted: boolean; message: string; franchiseId?: FranchiseCode; amountPaise?: number }) => void;
  onActionResult?: (msg: { ok: boolean; action: string; message: string }) => void;
  onError?: (code: string, message: string) => void;
}

export function useAuctionSocket({
  roomCode,
  enabled,
  onSnapshot,
  onBidResult,
  onActionResult,
  onError,
}: UseAuctionSocketOptions) {
  const [connectionState, setConnectionState] = useState<SocketConnectionState>('connecting');
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const lastEventSeqRef = useRef<number>(0);
  const retryCountRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef<boolean>(false);

  const callbacksRef = useRef({ onSnapshot, onBidResult, onActionResult, onError });
  callbacksRef.current = { onSnapshot, onBidResult, onActionResult, onError };

  const sendMessage = useCallback((msg: WsClientMessage): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  useEffect(() => {
    if (!enabled || !roomCode) return;
    unmountedRef.current = false;

    const connect = () => {
      if (unmountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/${encodeURIComponent(roomCode.toUpperCase())}`;

      setConnectionState(retryCountRef.current > 0 ? 'reconnecting' : 'connecting');
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) {
          ws.close();
          return;
        }
        retryCountRef.current = 0;
        setConnectionState('connected');

        // Request immediate catchup / authoritative resync
        ws.send(
          JSON.stringify({
            type: 'SYNC_REQUEST',
            lastEventSeq: lastEventSeqRef.current,
          } satisfies WsClientMessage)
        );
        ws.send(JSON.stringify({ type: 'PING', clientTimeMs: Date.now() } satisfies WsClientMessage));

        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PING', clientTimeMs: Date.now() } satisfies WsClientMessage));
          }
        }, 15_000);
      };

      ws.onmessage = (event) => {
        let msg: WsServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as WsServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'PONG') {
          const rtt = Date.now() - msg.clientTimeMs;
          const estimatedServerNow = msg.serverTimeMs + Math.trunc(rtt / 2);
          setServerOffsetMs(estimatedServerNow - Date.now());
          return;
        }

        if (msg.type === 'STATE_SNAPSHOT') {
          lastEventSeqRef.current = Math.max(lastEventSeqRef.current, msg.snapshot.lastEventSeq);
          setServerOffsetMs(msg.snapshot.serverTimeMs - Date.now());
          callbacksRef.current.onSnapshot(msg.snapshot);
          return;
        }

        if (msg.type === 'EVENTS_CATCHUP') {
          lastEventSeqRef.current = Math.max(lastEventSeqRef.current, msg.snapshot.lastEventSeq);
          setServerOffsetMs(msg.snapshot.serverTimeMs - Date.now());
          callbacksRef.current.onSnapshot(msg.snapshot);
          return;
        }

        if (msg.type === 'BID_RESULT') {
          callbacksRef.current.onBidResult?.(msg);
          return;
        }

        if (msg.type === 'ACTION_RESULT') {
          callbacksRef.current.onActionResult?.(msg);
          return;
        }

        if (msg.type === 'ERROR') {
          callbacksRef.current.onError?.(msg.code, msg.message);
        }
      };

      ws.onclose = (ev) => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (unmountedRef.current) return;
        if (ev.code === 4003) {
          setConnectionState('disconnected');
          return;
        }
        setConnectionState('reconnecting');
        const delayMs = Math.min(15_000, 1000 * Math.pow(2, retryCountRef.current));
        retryCountRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        // onclose handles reconnect backoff
      };
    };

    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [roomCode, enabled]);

  return {
    connectionState,
    serverOffsetMs,
    sendMessage,
  };
}
