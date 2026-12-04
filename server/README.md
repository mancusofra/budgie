# Budgie sync server (self-hosted)

Budgie can keep the same data on the app, the installable web version and the browser. The data
travels through **your own** small server on Cloudflare: there is no shared Budgie server and no
account. Everyone who wants sync runs their own copy of this folder.

The server is an encrypted mailbox: devices send the changes made on them and fetch the ones made
elsewhere. Everything is **encrypted on the devices** with a key derived from your sync code, so
the server (and you, from the Cloudflare dashboard) only ever sees unreadable blobs.

- Cloudflare Worker + D1 database, no dependencies.
- Fits comfortably in Cloudflare's free plan for personal use.
- Your configuration (`wrangler.toml`, `.dev.vars`) is git-ignored: never commit it, it identifies
  your server.

## Set it up

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and Node.js 22.

```bash
cd server
npm install
npx wrangler login                      # opens the browser once

npx wrangler d1 create budgie-sync      # prints a database_id
cp wrangler.toml.example wrangler.toml  # then paste the database_id into it

npm run db:migrate                      # creates the tables on Cloudflare
npm run deploy                          # prints your server's address
```

The address printed by `deploy` (e.g. `https://budgie-sync.<your-subdomain>.workers.dev`) is what
you type in Budgie: **Settings → Sync**.

To update the server later: `git pull`, then `npm run db:migrate` and `npm run deploy` again.

## Limits and settings

| Setting                                      | Where                           | Default |
| -------------------------------------------- | ------------------------------- | ------- |
| Vaults (sync codes) accepted                 | `MAX_VAULTS` in `wrangler.toml` | 5       |
| Requests per vault per minute                | `LIMITS` in `src/api.ts`        | 120     |
| Changes stored before a snapshot is required | `LIMITS`                        | 200,000 |
| Snapshot size                                | `LIMITS`                        | 20 MB   |

Once your devices are connected you can set `MAX_VAULTS` to the number of vaults you use, so nobody
else can open one on your server.

## Try it locally

```bash
npm run db:migrate:local
npm run dev                             # http://localhost:8787
```

## API (for the app)

Every request carries `Authorization: Bearer <token>` (derived from the sync code; the vault id is
its SHA-256) and `X-Budgie-Device: <device id>`.

| Request                                                  | Purpose                                                         |
| -------------------------------------------------------- | --------------------------------------------------------------- |
| `POST /v1/vault`                                         | create the vault (first device)                                 |
| `GET /v1/status`                                         | last change number, snapshot number                             |
| `POST /v1/changes` `{ changes: [{ hlc, blob }] }`        | send changes (retries are ignored)                              |
| `GET /v1/changes?after=N&limit=M`                        | changes after N; `409 snapshot-required` if they were compacted |
| `PUT /v1/snapshot` `{ upTo, blob }` / `GET /v1/snapshot` | full encrypted copy; older changes are dropped                  |
| `GET /v1/devices`, `DELETE /v1/devices/:id`              | connected devices, disconnect one                               |
| `DELETE /v1/vault`                                       | delete everything (when the sync code changes)                  |

The code is tested with the app's test suite (`__tests__/server`, on SQLite instead of D1).
