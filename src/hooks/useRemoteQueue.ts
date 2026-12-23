import { useState, useEffect, useCallback, useRef } from 'react';

export type RemoteQueueCommand =
  | { id: string; type: 'scan'; data: string; ts: number }
  | { id: string; type: 'clear'; ts: number }
  | { id: string; type: 'demo'; enabled: boolean; ts: number };

export type RemoteCommandPayload =
  | { type: 'scan'; data: string }
  | { type: 'clear' }
  | { type: 'demo'; enabled: boolean };

export type RemoteConnectionStatus = 'disabled' | 'connecting' | 'connected' | 'error';

export interface SendCommandResult {
  ok: boolean;
  error?: string;
}

const NTFY_BASE_URL = 'https://ntfy.sh';
const RELAY_API_PATH = '/api/queue';
const MAX_SEEN_IDS = 100;
const STALE_MESSAGE_TOLERANCE_MS = 10000;
const RELAY_POLL_INTERVAL_MS = 2000;

function sanitizeSegment(value: string, fallback: string): string {
  const cleaned = (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  return cleaned || fallback;
}

export function createSafeId(): string {
  return `id_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export function parseRoomCodeFromSearch(search: string): string {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('room') || '';
    return raw ? sanitizeSegment(raw, 'main') : 'main';
  } catch {
    return 'main';
  }
}

export function buildRemoteTopic(tenantSlug: string, roomCode: string): string {
  const safeTenant = sanitizeSegment(tenantSlug, 'default');
  const safeRoom = sanitizeSegment(roomCode, 'main');
  return `rqms_v1_${safeTenant}_${safeRoom}`;
}

interface UseRemoteQueueOptions {
  tenantSlug: string;
  roomCode: string;
  listen: boolean;
  onCommand?: (command: RemoteQueueCommand) => void;
}

export function useRemoteQueue({
  tenantSlug,
  roomCode,
  listen,
  onCommand,
}: UseRemoteQueueOptions) {
  const [status, setStatus] = useState<RemoteConnectionStatus>(
    listen ? 'connecting' : 'disabled'
  );
  const onCommandRef = useRef(onCommand);
  const seenIdsRef = useRef<string[]>([]);

  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);

  const topic = buildRemoteTopic(tenantSlug, roomCode);

  useEffect(() => {
    if (!listen) {
      setStatus('disabled');
      return;
    }

    const mountTime = Date.now();
    const mountUnixSec = Math.floor((mountTime - STALE_MESSAGE_TOLERANCE_MS) / 1000);
    let disposed = false;
    let pollTimer: number | null = null;
    let sseOpen = false;
    let eventSource: EventSource | null = null;
    let bc: BroadcastChannel | null = null;

    const handleRawCommand = (raw: string) => {
      if (disposed || !raw) return;
      try {
        const cmd = JSON.parse(raw) as Partial<RemoteQueueCommand>;
        if (!cmd || typeof cmd.id !== 'string' || typeof cmd.type !== 'string') {
          return;
        }

        // Ignore commands sent before this display mounted (prevents replay on reconnect/refresh)
        if (typeof cmd.ts === 'number' && cmd.ts < mountTime - STALE_MESSAGE_TOLERANCE_MS) {
          return;
        }

        // Deduplicate repeated deliveries across SSE / relay poll / BroadcastChannel
        const seen = seenIdsRef.current;
        if (seen.indexOf(cmd.id) !== -1) {
          return;
        }
        seen.push(cmd.id);
        if (seen.length > MAX_SEEN_IDS) {
          seen.shift();
        }

        if (cmd.type === 'scan' && typeof cmd.data === 'string') {
          onCommandRef.current?.({
            id: cmd.id,
            type: 'scan',
            data: cmd.data,
            ts: typeof cmd.ts === 'number' ? cmd.ts : Date.now(),
          });
        } else if (cmd.type === 'clear') {
          onCommandRef.current?.({
            id: cmd.id,
            type: 'clear',
            ts: typeof cmd.ts === 'number' ? cmd.ts : Date.now(),
          });
        } else if (cmd.type === 'demo' && typeof cmd.enabled === 'boolean') {
          onCommandRef.current?.({
            id: cmd.id,
            type: 'demo',
            enabled: cmd.enabled,
            ts: typeof cmd.ts === 'number' ? cmd.ts : Date.now(),
          });
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    const startRelayPolling = () => {
      if (disposed || pollTimer !== null) return;
      pollTimer = window.setInterval(async () => {
        if (disposed || sseOpen) return;
        try {
          const url = `${RELAY_API_PATH}?topic=${encodeURIComponent(topic)}&since=${mountUnixSec}`;
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) return;
          const data = (await res.json()) as { messages?: string[] };
          if (Array.isArray(data.messages)) {
            if (!disposed) setStatus('connected');
            for (let i = 0; i < data.messages.length; i++) {
              handleRawCommand(data.messages[i]);
            }
          }
        } catch {
          // silently retry on next interval
        }
      }, RELAY_POLL_INTERVAL_MS);
    };

    // 1. Instant same-browser tab sync via BroadcastChannel
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(topic);
        bc.onmessage = (event: MessageEvent) => {
          if (typeof event.data === 'string') {
            handleRawCommand(event.data);
          }
        };
      }
    } catch {
      // ignore if restricted
    }

    // 2. Direct SSE via ntfy.sh with automatic /api/queue polling fallback
    setStatus('connecting');
    if (typeof EventSource !== 'undefined') {
      const sseUrl = `${NTFY_BASE_URL}/${encodeURIComponent(topic)}/sse`;
      try {
        eventSource = new EventSource(sseUrl);

        eventSource.onopen = () => {
          sseOpen = true;
          if (!disposed) {
            setStatus('connected');
          }
        };

        eventSource.onerror = () => {
          sseOpen = false;
          if (!disposed) {
            startRelayPolling();
          }
        };

        eventSource.onmessage = (event: MessageEvent) => {
          if (disposed || !event.data) return;
          try {
            const envelope = JSON.parse(event.data) as {
              event?: string;
              message?: string;
            };
            if (envelope.event === 'message' && typeof envelope.message === 'string') {
              handleRawCommand(envelope.message);
            }
          } catch {
            // ignore malformed envelope
          }
        };
      } catch {
        startRelayPolling();
      }
    } else {
      startRelayPolling();
    }

    return () => {
      disposed = true;
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
      if (eventSource) {
        try {
          eventSource.close();
        } catch {
          // ignore
        }
      }
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
    };
  }, [listen, topic]);

  const sendCommand = useCallback(
    async (payload: RemoteCommandPayload): Promise<SendCommandResult> => {
      const command: RemoteQueueCommand = {
        ...payload,
        id: createSafeId(),
        ts: Date.now(),
      } as RemoteQueueCommand;
      const serialized = JSON.stringify(command);

      // 1. Always notify same-browser tabs immediately
      let broadcastSent = false;
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel(topic);
          bc.postMessage(serialized);
          bc.close();
          broadcastSent = true;
        }
      } catch {
        // ignore
      }

      // 2. Try direct ntfy.sh POST first
      let directError = '';
      try {
        const res = await fetch(`${NTFY_BASE_URL}/${encodeURIComponent(topic)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'text/plain;charset=UTF-8',
          },
          body: serialized,
        });

        if (res.ok) {
          return { ok: true };
        }
        directError =
          res.status === 429 ? '傳送過於頻繁，請稍候幾秒再試' : `HTTP ${res.status}`;
      } catch (err) {
        directError = err instanceof Error ? err.message : 'direct fetch failed';
      }

      // 3. Automatic same-origin relay fallback (/api/queue)
      try {
        const relayRes = await fetch(RELAY_API_PATH, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ topic, command }),
        });

        if (relayRes.ok) {
          return { ok: true };
        }

        if (relayRes.status === 429) {
          return {
            ok: false,
            error: '傳送過於頻繁，請稍候幾秒再試',
          };
        }

        if (broadcastSent) {
          return {
            ok: false,
            error: `已同步同機分頁，但遠端傳送失敗（${relayRes.status}）`,
          };
        }

        return {
          ok: false,
          error: `傳送失敗（relay HTTP ${relayRes.status}）`,
        };
      } catch {
        if (broadcastSent) {
          return {
            ok: false,
            error: `無法連線遠端服務（${directError}）`,
          };
        }
        return {
          ok: false,
          error: `網路連線異常（${directError}）`,
        };
      }
    },
    [topic]
  );

  return {
    topic,
    status,
    sendCommand,
  };
}
