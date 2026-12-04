/**
 * The self-hosted sync server (server/src) on an in-memory SQLite that plays D1.
 */
import { handle, LIMITS } from '../../server/src/api';

import { createD1 } from '../../test-utils/d1-sqlite';

const TOKEN = 'a'.repeat(43);
const OTHER = 'b'.repeat(43);
let db: ReturnType<typeof createD1>;
let now = 1_800_000_000_000;

beforeEach(() => {
  db = createD1();
  now += 10 * 60_000; // a fresh rate-limit window for every test
});
afterEach(() => db.close());

async function call(
  method: string,
  path: string,
  {
    token = TOKEN,
    device = 'iphone-1',
    body,
    name,
  }: { token?: string; device?: string; body?: unknown; name?: string } = {},
  env: Record<string, string> = {},
) {
  const headers: Record<string, string> = { 'X-Budgie-Device': device };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (name) headers['X-Budgie-Device-Name'] = name;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await handle(
    new Request(`https://sync.example${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { DB: db, ...env },
    now,
  );
  return { status: response.status, body: (await response.json().catch(() => null)) as any };
}

const change = (n: number, extra = '') => ({
  hlc: `hlc-${String(n).padStart(4, '0')}${extra}`,
  blob: `enc(${n})`,
});

describe('sync server', () => {
  it('answers CORS preflight and identifies itself', async () => {
    const pre = await handle(
      new Request('https://sync.example/v1/changes', { method: 'OPTIONS' }),
      { DB: db },
      now,
    );
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await call('GET', '/v1', { token: '' })).body).toEqual({
      name: 'budgie-sync',
      version: 1,
    });
  });

  it('requires a long token and a device id', async () => {
    expect((await call('GET', '/v1/status', { token: 'short' })).status).toBe(401);
    expect((await call('GET', '/v1/status', { device: '' })).status).toBe(400);
    expect((await call('GET', '/v1/status')).status).toBe(404); // no vault yet
  });

  it('creates a vault once, up to the configured limit', async () => {
    expect((await call('POST', '/v1/vault')).status).toBe(201);
    expect((await call('POST', '/v1/vault')).status).toBe(409);
    expect((await call('POST', '/v1/vault', { token: OTHER }, { MAX_VAULTS: '1' })).body).toEqual({
      error: 'vault-limit',
    });
  });

  it('push and pull: numbered in order, retries ignored, other vaults separate', async () => {
    await call('POST', '/v1/vault');
    await call('POST', '/v1/vault', { token: OTHER });
    const pushed = await call('POST', '/v1/changes', { body: { changes: [change(1), change(2)] } });
    expect(pushed.body).toEqual({ accepted: 2, lastSeq: 2 });
    // The same changes again (a retry after a network error): not stored twice
    await call('POST', '/v1/changes', {
      device: 'pc-1',
      body: { changes: [change(2), change(3)] },
    });

    const pulled = await call('GET', '/v1/changes?after=0');
    expect(pulled.body.changes.map((c: any) => [c.seq, c.hlc, c.device])).toEqual([
      [1, 'hlc-0001', 'iphone-1'],
      [2, 'hlc-0002', 'iphone-1'],
      [4, 'hlc-0003', 'pc-1'],
    ]);
    expect((await call('GET', '/v1/changes?after=2')).body.changes.map((c: any) => c.seq)).toEqual([
      4,
    ]);
    expect((await call('GET', '/v1/changes?after=0', { token: OTHER })).body.changes).toEqual([]);
  });

  it('pages long pulls', async () => {
    await call('POST', '/v1/vault');
    await call('POST', '/v1/changes', {
      body: { changes: Array.from({ length: 5 }, (_, i) => change(i)) },
    });
    const page = await call('GET', '/v1/changes?after=0&limit=2');
    expect(page.body.changes).toHaveLength(2);
    expect(page.body.more).toBe(true);
  });

  it('rejects invalid and oversized changes', async () => {
    await call('POST', '/v1/vault');
    expect((await call('POST', '/v1/changes', { body: { changes: [{ hlc: 1 }] } })).status).toBe(
      400,
    );
    const big = { hlc: 'x', blob: 'z'.repeat(LIMITS.changeBytes + 1) };
    expect((await call('POST', '/v1/changes', { body: { changes: [big] } })).status).toBe(413);
  });

  it('snapshot: replaces the older changes; late devices are told to fetch it', async () => {
    await call('POST', '/v1/vault');
    await call('POST', '/v1/changes', { body: { changes: [change(1), change(2), change(3)] } });
    const big = 'S'.repeat(LIMITS.snapshotPartBytes * 2 + 10); // stored in parts
    expect((await call('PUT', '/v1/snapshot', { body: { upTo: 2, blob: big } })).body).toEqual({
      snapshotSeq: 2,
    });
    expect((await call('GET', '/v1/changes?after=0')).body).toEqual({
      error: 'snapshot-required',
      snapshotSeq: 2,
    });
    const snap = await call('GET', '/v1/snapshot');
    expect(snap.body.seq).toBe(2);
    expect(snap.body.blob).toBe(big);
    expect((await call('GET', '/v1/changes?after=2')).body.changes.map((c: any) => c.seq)).toEqual([
      3,
    ]);
    // Not beyond the last change, not backwards
    expect((await call('PUT', '/v1/snapshot', { body: { upTo: 9, blob: 'x' } })).status).toBe(400);
    expect((await call('PUT', '/v1/snapshot', { body: { upTo: 1, blob: 'x' } })).status).toBe(400);
  });

  it('lists devices and disconnects one', async () => {
    await call('POST', '/v1/vault', { name: 'enc-iphone' });
    await call('GET', '/v1/status', { device: 'pc-1', name: 'enc-pc' });
    const list = (await call('GET', '/v1/devices')).body.devices;
    expect(list.map((d: any) => [d.id, d.name, d.current])).toEqual(
      expect.arrayContaining([
        ['iphone-1', 'enc-iphone', true],
        ['pc-1', 'enc-pc', false],
      ]),
    );
    expect((await call('DELETE', '/v1/devices/iphone-1')).status).toBe(400); // not itself
    await call('DELETE', '/v1/devices/pc-1');
    expect((await call('GET', '/v1/status', { device: 'pc-1' })).body).toEqual({
      error: 'device-disconnected',
    });
  });

  it('rate-limits a vault', async () => {
    await call('POST', '/v1/vault');
    let last = 200;
    for (let i = 0; i <= LIMITS.requestsPerMinute; i++)
      last = (await call('GET', '/v1/status')).status;
    expect(last).toBe(429);
  });

  it('deletes a whole vault (new sync code)', async () => {
    await call('POST', '/v1/vault');
    await call('POST', '/v1/changes', { body: { changes: [change(1)] } });
    expect((await call('DELETE', '/v1/vault')).body).toEqual({ deleted: true });
    expect((await call('GET', '/v1/status')).status).toBe(404);
    expect((await call('POST', '/v1/vault')).status).toBe(201);
  });
});
