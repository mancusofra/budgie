CREATE TABLE `debts` (
	`id` text PRIMARY KEY NOT NULL,
	`direction` text NOT NULL,
	`person` text NOT NULL,
	`amount` integer NOT NULL,
	`repaid` integer DEFAULT 0 NOT NULL,
	`note` text,
	`date` integer NOT NULL,
	`settled_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `debts_direction_idx` ON `debts` (`direction`,`settled_at`);
--> statement-breakpoint
-- Sync bookkeeping and outbox for debts, as migrations 0006 and 0008 do for
-- the other synced tables (generated from src/sync/tables.ts).
CREATE TRIGGER `debts_updated_insert` AFTER INSERT ON `debts` WHEN NEW.`updated_at` = 0
BEGIN
  UPDATE `debts` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `debts_updated_update` AFTER UPDATE ON `debts` WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
  UPDATE `debts` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `debts_tombstone` AFTER DELETE ON `debts`
BEGIN
  INSERT OR REPLACE INTO `sync_tombstones` (`table_name`, `row_id`, `deleted_at`)
  VALUES ('debts', OLD.`id`, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `debts_untombstone` AFTER INSERT ON `debts`
BEGIN
  DELETE FROM `sync_tombstones` WHERE `table_name` = 'debts' AND `row_id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `debts_outbox_insert` AFTER INSERT ON `debts`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('debts', NEW.`id`, 'upsert', NULL, json_object('id', NEW.`id`, 'direction', NEW.`direction`, 'person', NEW.`person`, 'amount', NEW.`amount`, 'repaid', NEW.`repaid`, 'note', NEW.`note`, 'date', NEW.`date`, 'settled_at', NEW.`settled_at`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `debts_outbox_update` AFTER UPDATE ON `debts`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('debts', NEW.`id`, 'upsert', json_array(CASE WHEN OLD.`id` IS NOT NEW.`id` THEN 'id' END, CASE WHEN OLD.`direction` IS NOT NEW.`direction` THEN 'direction' END, CASE WHEN OLD.`person` IS NOT NEW.`person` THEN 'person' END, CASE WHEN OLD.`amount` IS NOT NEW.`amount` THEN 'amount' END, CASE WHEN OLD.`repaid` IS NOT NEW.`repaid` THEN 'repaid' END, CASE WHEN OLD.`note` IS NOT NEW.`note` THEN 'note' END, CASE WHEN OLD.`date` IS NOT NEW.`date` THEN 'date' END, CASE WHEN OLD.`settled_at` IS NOT NEW.`settled_at` THEN 'settled_at' END, CASE WHEN OLD.`created_at` IS NOT NEW.`created_at` THEN 'created_at' END), json_object('id', NEW.`id`, 'direction', NEW.`direction`, 'person', NEW.`person`, 'amount', NEW.`amount`, 'repaid', NEW.`repaid`, 'note', NEW.`note`, 'date', NEW.`date`, 'settled_at', NEW.`settled_at`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `debts_outbox_delete` AFTER DELETE ON `debts`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('debts', OLD.`id`, 'delete', NULL, NULL, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
