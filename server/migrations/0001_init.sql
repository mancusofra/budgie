-- Budgie sync server: an encrypted mailbox of changes per vault.
-- The server never sees the data: every change and snapshot is an opaque,
-- client-side encrypted blob. A vault is identified by the SHA-256 of its
-- access token, which is derived from the sync code on the devices.

CREATE TABLE vaults (
  id TEXT PRIMARY KEY,             -- hex SHA-256 of the access token
  created_at INTEGER NOT NULL,
  last_seq INTEGER NOT NULL DEFAULT 0,      -- last change number handed out
  snapshot_seq INTEGER NOT NULL DEFAULT 0   -- changes up to here are in the snapshot
);

CREATE TABLE changes (
  vault_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  hlc TEXT NOT NULL,               -- logical timestamp (also used to drop retries)
  device TEXT NOT NULL,
  blob TEXT NOT NULL,              -- encrypted change
  created_at INTEGER NOT NULL,
  PRIMARY KEY (vault_id, seq)
) WITHOUT ROWID;
CREATE UNIQUE INDEX changes_hlc ON changes (vault_id, hlc);

CREATE TABLE snapshot_parts (
  vault_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  blob TEXT NOT NULL,
  PRIMARY KEY (vault_id, part)
) WITHOUT ROWID;

CREATE TABLE devices (
  vault_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',   -- set by the app (encrypted)
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  blocked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (vault_id, id)
) WITHOUT ROWID;

CREATE TABLE rate (
  vault_id TEXT NOT NULL,
  window INTEGER NOT NULL,         -- minute (ms / 60000)
  count INTEGER NOT NULL,
  PRIMARY KEY (vault_id, window)
) WITHOUT ROWID;
