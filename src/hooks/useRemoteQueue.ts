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
const MAX_SEEN_IDS = 100;
const STALE_MESSAGE_TOLERANCE_MS = 10000;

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

    if (typeof EventSource === 'undefined') {
      setStatus('error');
      return;
    }

    const mountTime = Date.now();
    const sseUrl = `${NTFY_BASE_URL}/${encodeURIComponent(topic)}/sse`;
    let eventSource: EventSource | null = null;
    let disposed = false;

    setStatus('connecting');

    try {
      eventSource = new EventSource(sseUrl);

      eventSource.onopen = () => {
        if (!disposed) {
          setStatus('connected');
        }
      };

      eventSource.onerror = () => {
        if (!disposed) {
          setStatus('error');
        }
      };

      eventSource.onmessage = (event: MessageEvent) => {
        if (disposed || !event.data) return;

        try {
          const envelope = JSON.parse(event.data) as {
            event?: string;
            message?: string;
          };
          if (envelope.event !== 'message' || typeof envelope.message !== 'string') {
            return;
          }

          const cmd = JSON.parse(envelope.message) as Partial<RemoteQueueCommand>;
          if (!cmd || typeof cmd.id !== 'string' || typeof cmd.type !== 'string') {
            return;
          }

          // Ignore commands sent before this display mounted (prevents replay on reconnect/refresh)
          if (typeof cmd.ts === 'number' && cmd.ts < mountTime - STALE_MESSAGE_TOLERANCE_MS) {
            return;
          }

          // Deduplicate repeated deliveries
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
    } catch {
      setStatus('error');
    }

    return () => {
      disposed = true;
      if (eventSource) {
        try {
          eventSource.close();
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

      try {
        const res = await fetch(`${NTFY_BASE_URL}/${encodeURIComponent(topic)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'text/plain;charset=UTF-8',
          },
          body: JSON.stringify(command),
        });

        if (res.status === 429) {
          return {
            ok: false,
            error: '傳送過於頻繁，請稍候幾秒再試',
          };
        }

        if (!res.ok) {
          return {
            ok: false,
            error: `傳送失敗（HTTP ${res.status}）`,
          };
        }

        return { ok: true };
      } catch {
        return {
          ok: false,
          error: '網路連線異常，請檢查手機網路後重試',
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
