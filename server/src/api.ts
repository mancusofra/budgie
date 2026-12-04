import type { D1Database, Env } from './d1';

/**
 * Budgie sync server: an encrypted mailbox of changes. Devices push the
 * changes made on them and pull the ones made elsewhere; every change and
 * snapshot is encrypted on the device, the server only stores and numbers
 * them. It never merges anything: merging happens on the devices.
 *
 * Auth: "Authorization: Bearer <token>", the token being derived from the
 * sync code on the devices. The vault id is its SHA-256, so the server never
 * stores the token. Every request also names its device (X-Budgie-Device).
 */

export const LIMITS = {
  requestsPerMinute: 120,
  changesPerPush: 1000,
  changeBytes: 64 * 1024,
  pullLimit: 1000,
  /** Beyond this many stored changes the devices must upload a snapshot. */
  storedChanges: 200_000,
  snapshotBytes: 20 * 1024 * 1024,
  snapshotPartBytes: 1024 * 1024,
  deviceName: 200,
  defaultMaxVaults: 5,
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, X-Budgie-Device, X-Budgie-Device-Name',
  'Access-Control-Max-Age': '86400',
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

type Ctx = { db: D1Database; vaultId: string; device: string; now: number };
type Vault = { id: string; last_seq: number; snapshot_seq: number };

export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    if (path === '' || path === '/v1') return json({ name: 'budgie-sync', version: 1 });

    const auth = request.headers.get('Authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (token.length < 32) throw new HttpError(401, 'unauthorized');
    const device = (request.headers.get('X-Budgie-Device') ?? '').trim();
    if (!/^[\w-]{4,64}$/.test(device)) throw new HttpError(400, 'device-required');
    const ctx: Ctx = { db: env.DB, vaultId: await sha256Hex(token), device, now };

    if (path === '/v1/vault' && request.method === 'POST')
      return await createVault(ctx, env, request);

    const vault = await ctx.db
      .prepare('SELECT id, last_seq, snapshot_seq FROM vaults WHERE id = ?')
      .bind(ctx.vaultId)
      .first<Vault>();
    if (!vault) throw new HttpError(404, 'vault-not-found');
    await rateLimit(ctx);
    await touchDevice(ctx, request);

    const route = `${request.method} ${path}`;
    if (route === 'GET /v1/status') return status(ctx, vault);
    if (route === 'POST /v1/changes') return await push(ctx, request);
    if (route === 'GET /v1/changes') return await pull(ctx, vault, url);
    if (route === 'PUT /v1/snapshot') return await putSnapshot(ctx, request);
    if (route === 'GET /v1/snapshot') return await getSnapshot(ctx, vault);
    if (route === 'GET /v1/devices') return await listDevices(ctx);
    if (request.method === 'DELETE' && path.startsWith('/v1/devices/')) {
      return await blockDevice(ctx, decodeURIComponent(path.slice('/v1/devices/'.length)));
    }
    if (route === 'DELETE /v1/vault') return await deleteVault(ctx);
    throw new HttpError(404, 'not-found');
  } catch (error) {
    if (error instanceof HttpError)
      return json({ error: error.code, ...error.extra }, error.status);
    console.error(error);
    return json({ error: 'server-error' }, 500);
  }
}

async function readJson<T>(request: Request, maxBytes: number): Promise<T> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw new HttpError(413, 'too-large');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, 'invalid-json');
  }
}

async function createVault(ctx: Ctx, env: Env, request: Request) {
  const max = Number(env.MAX_VAULTS ?? LIMITS.defaultMaxVaults);
  const existing = await ctx.db
    .prepare('SELECT id FROM vaults WHERE id = ?')
    .bind(ctx.vaultId)
    .first();
  if (existing) throw new HttpError(409, 'vault-exists');
  const count = await ctx.db.prepare('SELECT COUNT(*) AS n FROM vaults').first<{ n: number }>();
  if ((count?.n ?? 0) >= max) throw new HttpError(403, 'vault-limit');
  await ctx.db
    .prepare('INSERT INTO vaults (id, created_at) VALUES (?, ?)')
    .bind(ctx.vaultId, ctx.now)
    .run();
  await touchDevice(ctx, request);
  return json({ lastSeq: 0, snapshotSeq: 0 }, 201);
}

async function rateLimit(ctx: Ctx) {
  const window = Math.floor(ctx.now / 60_000);
  const row = await ctx.db
    .prepare(
      `INSERT INTO rate (vault_id, window, count) VALUES (?, ?, 1)
       ON CONFLICT (vault_id, window) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(ctx.vaultId, window)
    .first<{ count: number }>();
  if ((row?.count ?? 0) > LIMITS.requestsPerMinute) {
    throw new HttpError(429, 'rate-limited', { retryAfter: 60 });
  }
  if (Math.random() < 0.02) {
    await ctx.db
      .prepare('DELETE FROM rate WHERE window < ?')
      .bind(window - 5)
      .run();
  }
}

async function touchDevice(ctx: Ctx, request: Request) {
  const name = (request.headers.get('X-Budgie-Device-Name') ?? '').slice(0, LIMITS.deviceName);
  const row = await ctx.db
    .prepare(
      `INSERT INTO devices (vault_id, id, name, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (vault_id, id) DO UPDATE SET last_seen = excluded.last_seen,
         name = CASE WHEN excluded.name = '' THEN devices.name ELSE excluded.name END
       RETURNING blocked`,
    )
    .bind(ctx.vaultId, ctx.device, name, ctx.now, ctx.now)
    .first<{ blocked: number }>();
  if (row?.blocked) throw new HttpError(403, 'device-disconnected');
}

function status(ctx: Ctx, vault: Vault) {
  return json({ lastSeq: vault.last_seq, snapshotSeq: vault.snapshot_seq });
}

type PushBody = { changes?: { hlc?: unknown; blob?: unknown }[] };

async function push(ctx: Ctx, request: Request) {
  const body = await readJson<PushBody>(
    request,
    LIMITS.changesPerPush * (LIMITS.changeBytes + 200),
  );
  const changes = body.changes ?? [];
  if (!Array.isArray(changes) || changes.length > LIMITS.changesPerPush) {
    throw new HttpError(400, 'invalid-changes');
  }
  for (const c of changes) {
    if (typeof c.hlc !== 'string' || c.hlc.length > 100 || typeof c.blob !== 'string') {
      throw new HttpError(400, 'invalid-changes');
    }
    if (c.blob.length > LIMITS.changeBytes) throw new HttpError(413, 'change-too-large');
  }
  const stored = await ctx.db
    .prepare('SELECT COUNT(*) AS n FROM changes WHERE vault_id = ?')
    .bind(ctx.vaultId)
    .first<{ n: number }>();
  if ((stored?.n ?? 0) + changes.length > LIMITS.storedChanges) {
    throw new HttpError(507, 'snapshot-required');
  }
  if (changes.length === 0) return json({ accepted: 0 });

  // Reserve a range of numbers, then insert (a retry of the same change is ignored)
  const reserved = await ctx.db
    .prepare('UPDATE vaults SET last_seq = last_seq + ? WHERE id = ? RETURNING last_seq')
    .bind(changes.length, ctx.vaultId)
    .first<{ last_seq: number }>();
  const first = (reserved?.last_seq ?? 0) - changes.length + 1;
  await ctx.db.batch(
    changes.map((c, i) =>
      ctx.db
        .prepare(
          `INSERT OR IGNORE INTO changes (vault_id, seq, hlc, device, blob, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(ctx.vaultId, first + i, c.hlc, ctx.device, c.blob, ctx.now),
    ),
  );
  return json({ accepted: changes.length, lastSeq: reserved?.last_seq ?? 0 });
}

async function pull(ctx: Ctx, vault: Vault, url: URL) {
  const after = Math.max(0, Number(url.searchParams.get('after') ?? 0) || 0);
  const limit = Math.min(
    LIMITS.pullLimit,
    Math.max(1, Number(url.searchParams.get('limit') ?? LIMITS.pullLimit) || LIMITS.pullLimit),
  );
  // Older changes were folded into the snapshot: start from there
  if (after < vault.snapshot_seq) {
    throw new HttpError(409, 'snapshot-required', { snapshotSeq: vault.snapshot_seq });
  }
  const { results } = await ctx.db
    .prepare(
      `SELECT seq, hlc, device, blob FROM changes
       WHERE vault_id = ? AND seq > ? ORDER BY seq LIMIT ?`,
    )
    .bind(ctx.vaultId, after, limit)
    .all<{ seq: number; hlc: string; device: string; blob: string }>();
  const last = results.length ? results[results.length - 1].seq : after;
  return json({
    changes: results,
    lastSeq: vault.last_seq,
    snapshotSeq: vault.snapshot_seq,
    more: last < vault.last_seq && results.length === limit,
  });
}

async function putSnapshot(ctx: Ctx, request: Request) {
  const body = await readJson<{ upTo?: unknown; blob?: unknown }>(
    request,
    LIMITS.snapshotBytes + 1000,
  );
  const vault = await ctx.db
    .prepare('SELECT last_seq, snapshot_seq FROM vaults WHERE id = ?')
    .bind(ctx.vaultId)
    .first<Vault>();
  const upTo = Number(body.upTo);
  if (
    typeof body.blob !== 'string' ||
    !Number.isInteger(upTo) ||
    !vault ||
    upTo < vault.snapshot_seq ||
    upTo > vault.last_seq
  ) {
    throw new HttpError(400, 'invalid-snapshot');
  }
  const blob = body.blob;
  const parts: string[] = [];
  for (let i = 0; i < blob.length; i += LIMITS.snapshotPartBytes) {
    parts.push(blob.slice(i, i + LIMITS.snapshotPartBytes));
  }
  const db = ctx.db;
  await db.batch([
    db.prepare('DELETE FROM snapshot_parts WHERE vault_id = ?').bind(ctx.vaultId),
    ...parts.map((p, i) =>
      db
        .prepare('INSERT INTO snapshot_parts (vault_id, part, blob) VALUES (?, ?, ?)')
        .bind(ctx.vaultId, i, p),
    ),
    db.prepare('DELETE FROM changes WHERE vault_id = ? AND seq <= ?').bind(ctx.vaultId, upTo),
    db.prepare('UPDATE vaults SET snapshot_seq = ? WHERE id = ?').bind(upTo, ctx.vaultId),
  ]);
  return json({ snapshotSeq: upTo });
}

async function getSnapshot(ctx: Ctx, vault: Vault) {
  const { results } = await ctx.db
    .prepare('SELECT blob FROM snapshot_parts WHERE vault_id = ? ORDER BY part')
    .bind(ctx.vaultId)
    .all<{ blob: string }>();
  if (results.length === 0) throw new HttpError(404, 'no-snapshot');
  return json({ seq: vault.snapshot_seq, blob: results.map((r) => r.blob).join('') });
}

async function listDevices(ctx: Ctx) {
  const { results } = await ctx.db
    .prepare(
      `SELECT id, name, first_seen AS firstSeen, last_seen AS lastSeen, blocked
       FROM devices WHERE vault_id = ? ORDER BY last_seen DESC`,
    )
    .bind(ctx.vaultId)
    .all<{ id: string; name: string; firstSeen: number; lastSeen: number; blocked: number }>();
  return json({
    devices: results.map((d) => ({
      ...d,
      blocked: Boolean(d.blocked),
      current: d.id === ctx.device,
    })),
  });
}

async function blockDevice(ctx: Ctx, id: string) {
  if (id === ctx.device) throw new HttpError(400, 'cannot-disconnect-self');
  await ctx.db
    .prepare('UPDATE devices SET blocked = 1 WHERE vault_id = ? AND id = ?')
    .bind(ctx.vaultId, id)
    .run();
  return json({ disconnected: id });
}

/** Removes the vault and everything in it (used when the sync code changes). */
async function deleteVault(ctx: Ctx) {
  const db = ctx.db;
  await db.batch(
    ['changes', 'snapshot_parts', 'devices', 'rate'].map((t) =>
      db.prepare(`DELETE FROM ${t} WHERE vault_id = ?`).bind(ctx.vaultId),
    ),
  );
  await db.prepare('DELETE FROM vaults WHERE id = ?').bind(ctx.vaultId).run();
  return json({ deleted: true });
}
