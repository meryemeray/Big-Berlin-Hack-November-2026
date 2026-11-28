import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface VonageRequest {
  method: string;
  path: string;
  authorization: string | undefined;
  body: unknown;
}

export interface FakeVonage {
  url: string;
  /** The code every text "contains". */
  code: string;
  /** Numbers texted so far (E.164 digits, as Vonage gets them). */
  readonly sentTo: string[];
  readonly requests: VonageRequest[];
  /** Answer 409 to the next start, like Vonage does while a code is still on its way. */
  busy: boolean;
  close(): Promise<void>;
}

/**
 * Stand-in for Vonage Verify v2 (api.nexmo.com/v2/verify) with its status codes: 202 on
 * start, 200 "completed" for the right code, 400 for a wrong one, 410 after three wrong
 * ones, 404 for an unknown request. The app sends every Vonage call here in E2E runs, so
 * no real text is ever sent.
 */
export async function startFakeVonage(code = '424242'): Promise<FakeVonage> {
  const pending = new Map<string, { to: string; wrong: number }>();
  const fake: FakeVonage = {
    url: '',
    code,
    sentTo: [],
    requests: [],
    busy: false,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };

  const server = createServer(async (req, res) => {
    const body = await readJson(req);
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    fake.requests.push({
      method: req.method ?? 'GET',
      path,
      authorization: req.headers.authorization,
      body,
    });
    const send = (status: number, payload?: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(payload === undefined ? '' : JSON.stringify(payload));
    };
    const expected = `Basic ${Buffer.from('e2e-key:e2e-secret').toString('base64')}`;
    if (req.headers.authorization !== expected) return send(401, { title: 'Unauthorized' });

    if (req.method === 'POST' && path === '/v2/verify') {
      if (fake.busy) {
        fake.busy = false;
        return send(409, {
          title: 'Conflict',
          detail: 'Concurrent verifications to the same number are not allowed.',
        });
      }
      const to = (body as { workflow?: { to?: string }[] } | undefined)?.workflow?.[0]?.to ?? '';
      const requestId = randomUUID();
      pending.set(requestId, { to, wrong: 0 });
      fake.sentTo.push(to);
      return send(202, { request_id: requestId });
    }

    const match = /^\/v2\/verify\/([\w-]+)$/.exec(path);
    const request = match?.[1] ? pending.get(match[1]) : undefined;
    if (match && req.method === 'DELETE') {
      if (match[1]) pending.delete(match[1]);
      return send(204);
    }
    if (match && req.method === 'POST') {
      if (!request || !match[1]) return send(404, { title: 'Not Found' });
      if ((body as { code?: string } | undefined)?.code === fake.code) {
        pending.delete(match[1]);
        return send(200, { request_id: match[1], status: 'completed' });
      }
      request.wrong += 1;
      if (request.wrong >= 3) {
        pending.delete(match[1]);
        return send(410, {
          title: 'Gone',
          detail: 'An incorrect code has been provided too many times.',
        });
      }
      return send(400, { title: 'Invalid Code' });
    }
    send(404, { title: 'Not Found' });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return fake;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : undefined;
}
