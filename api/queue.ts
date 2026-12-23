const NTFY_BASE_URL = 'https://ntfy.sh';
const TOPIC_REGEX = /^rqms_v1_[a-z0-9_-]{1,80}$/;

interface VercelRequestLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
}

function getQueryParam(
  query: Record<string, string | string[] | undefined> | undefined,
  key: string
): string {
  const value = query?.[key];
  if (Array.isArray(value)) return value[0] || '';
  return typeof value === 'string' ? value : '';
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'POST') {
    let payload: { topic?: unknown; command?: unknown } = {};
    try {
      if (typeof req.body === 'string') {
        payload = JSON.parse(req.body);
      } else if (req.body && typeof req.body === 'object') {
        payload = req.body as { topic?: unknown; command?: unknown };
      }
    } catch {
      res.status(400).json({ error: 'Invalid JSON body' });
      return;
    }

    const topic = typeof payload.topic === 'string' ? payload.topic : '';
    if (!TOPIC_REGEX.test(topic)) {
      res.status(400).json({ error: 'Invalid topic' });
      return;
    }

    const bodyStr = JSON.stringify(payload.command ?? {});
    if (bodyStr.length > 512) {
      res.status(400).json({ error: 'Payload too large' });
      return;
    }

    try {
      const upstream = await fetch(`${NTFY_BASE_URL}/${encodeURIComponent(topic)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=UTF-8',
        },
        body: bodyStr,
      });

      const text = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: `Upstream HTTP ${upstream.status}`,
          detail: text.slice(0, 200),
        });
        return;
      }

      res.status(200).json({ ok: true });
      return;
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Upstream fetch failed',
      });
      return;
    }
  }

  if (req.method === 'GET') {
    const topic = getQueryParam(req.query, 'topic');
    if (!TOPIC_REGEX.test(topic)) {
      res.status(400).json({ error: 'Invalid topic' });
      return;
    }

    const rawSince = getQueryParam(req.query, 'since');
    const since = /^\d{1,12}$/.test(rawSince) ? rawSince : 'all';

    try {
      const upstream = await fetch(
        `${NTFY_BASE_URL}/${encodeURIComponent(topic)}/json?poll=1&since=${encodeURIComponent(since)}`,
        { method: 'GET' }
      );

      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `Upstream HTTP ${upstream.status}` });
        return;
      }

      const ndjson = await upstream.text();
      const messages: string[] = [];
      for (const line of ndjson.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as { event?: string; message?: string };
          if (parsed.event === 'message' && typeof parsed.message === 'string') {
            messages.push(parsed.message);
          }
        } catch {
          // skip malformed line
        }
      }

      res.status(200).json({ messages });
      return;
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Upstream poll failed',
      });
      return;
    }
  }

  res.status(405).json({ error: 'Method not allowed' });
}
