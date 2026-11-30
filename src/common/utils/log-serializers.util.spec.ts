import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { Writable } from 'stream';
import pinoHttp from 'pino-http';
import { serializeRequest, serializeResponse } from './log-serializers.util';

const CRON_SECRET = 'cron-secret-value-123';
const MEMBER_TOKEN = 'member-access-token-456';
const MAGIC_TOKEN = 'magic-link-token-789';

describe('request log serializers', () => {
  let server: Server;
  let lines: string[];
  let baseUrl: string;

  beforeEach(async () => {
    lines = [];
    const stream = new Writable({
      write(chunk: Buffer, _enc, cb) {
        lines.push(chunk.toString());
        cb();
      },
    });
    // Same options as LoggerModule.forRoot in app.module.ts.
    const logger = pinoHttp(
      {
        serializers: { req: serializeRequest, res: serializeResponse },
        redact: {
          paths: ['req.headers.authorization', 'req.params', 'req.query'],
          censor: '[REDACTED]',
        },
      },
      stream,
    );

    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      // Mimic Express populating route params before the response finishes.
      (req as IncomingMessage & { params: object }).params = {
        token: MAGIC_TOKEN,
      };
      logger(req, res);
      res.statusCode = 200;
      res.setHeader('set-cookie', `session=${MEMBER_TOKEN}`);
      res.end('ok');
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  async function request(path: string, headers: Record<string, string>) {
    await fetch(`${baseUrl}${path}`, { headers });
    // Give pino a tick to flush the "request completed" line.
    await new Promise((resolve) => setImmediate(resolve));
    return lines.join('\n');
  }

  it('never logs the Authorization header, cookies or route params', async () => {
    const out = await request(`/api/v1/profile/${MAGIC_TOKEN}`, {
      authorization: `Bearer ${CRON_SECRET}`,
      cookie: `session=${MEMBER_TOKEN}`,
    });

    expect(lines.length).toBeGreaterThan(0);
    expect(out).not.toContain(CRON_SECRET);
    expect(out).not.toContain(MEMBER_TOKEN);
    expect(out).not.toContain(MAGIC_TOKEN);

    const entry = JSON.parse(lines[lines.length - 1]) as {
      req: Record<string, unknown>;
      res: Record<string, unknown>;
    };
    expect(Object.keys(entry.req).sort()).toEqual(
      ['id', 'method', 'remoteAddress', 'url'].sort(),
    );
    expect(entry.req.url).toBe('/api/v1/profile/:token');
    expect(entry.res).toEqual({ statusCode: 200 });
  });

  it('serializes a bare request object without headers or params', () => {
    const out = serializeRequest({
      id: 1,
      method: 'POST',
      url: `/api/v1/profile/${MAGIC_TOKEN}`,
      headers: { authorization: `Bearer ${CRON_SECRET}` },
      params: { token: MAGIC_TOKEN },
    } as never);
    expect(JSON.stringify(out)).not.toContain(CRON_SECRET);
    expect(JSON.stringify(out)).not.toContain(MAGIC_TOKEN);
  });
});
