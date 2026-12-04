-- Sync bookkeeping kept by SQLite itself, so every write path is covered
-- (repositories, bulk inserts, restore) without changing any query:
-- * updated_at: set on insert when left at 0, and on every update that
--   doesn't set it explicitly (the sync engine will set it to remote values);
-- * sync_tombstones: one row per deleted id; inserting the id again removes it.
-- Time in milliseconds since 1970 (julianday works on every SQLite version).
UPDATE `accounts` SET `updated_at` = `created_at` WHERE `updated_at` = 0;
--> statement-breakpoint
UPDATE `categories` SET `updated_at` = `created_at` WHERE `updated_at` = 0;
--> statement-breakpoint
UPDATE `budgets` SET `updated_at` = `created_at` WHERE `updated_at` = 0;
--> statement-breakpoint
UPDATE `budget_months` SET `updated_at` = `created_at` WHERE `updated_at` = 0;
--> statement-breakpoint
UPDATE `settings` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `updated_at` = 0;
--> statement-breakpoint
CREATE TRIGGER `accounts_updated_insert` AFTER INSERT ON `accounts` WHEN NEW.`updated_at` = 0
BEGIN
  UPDATE `accounts` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `accounts_updated_update` AFTER UPDATE ON `accounts` WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
  UPDATE `accounts` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `accounts_tombstone` AFTER DELETE ON `accounts`
BEGIN
  INSERT OR REPLACE INTO `sync_tombstones` (`table_name`, `row_id`, `deleted_at`)
  VALUES ('accounts', OLD.`id`, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `accounts_untombstone` AFTER INSERT ON `accounts`
BEGIN
  DELETE FROM `sync_tombstones` WHERE `table_name` = 'accounts' AND `row_id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `categories_updated_insert` AFTER INSERT ON `categories` WHEN NEW.`updated_at` = 0
BEGIN
  UPDATE `categories` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `categories_updated_update` AFTER UPDATE ON `categories` WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
  UPDATE `categories` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `categories_tombstone` AFTER DELETE ON `categories`
BEGIN
  INSERT OR REPLACE INTO `sync_tombstones` (`table_name`, `row_id`, `deleted_at`)
  VALUES ('categories', OLD.`id`, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `categories_untombstone` AFTER INSERT ON `categories`
BEGIN
  DELETE FROM `sync_tombstones` WHERE `table_name` = 'categories' AND `row_id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `budgets_updated_insert` AFTER INSERT ON `budgets` WHEN NEW.`updated_at` = 0
BEGIN
  UPDATE `budgets` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `budgets_updated_update` AFTER UPDATE ON `budgets` WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
  UPDATE `budgets` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `budgets_tombstone` AFTER DELETE ON `budgets`
BEGIN
  INSERT OR REPLACE INTO `sync_tombstones` (`table_name`, `row_id`, `deleted_at`)
  VALUES ('budgets', OLD.`id`, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `budgets_untombstone` AFTER INSERT ON `budgets`
BEGIN
  DELETE FROM `sync_tombstones` WHERE `table_name` = 'budgets' AND `row_id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `budget_months_updated_insert` AFTER INSERT ON `budget_months` WHEN NEW.`updated_at` = 0
BEGIN
  UPDATE `budget_months` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `month` = NEW.`month`;
END;
--> statement-breakpoint
CREATE TRIGGER `budget_months_updated_update` AFTER UPDATE ON `budget_months` WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
  UPDATE `budget_months` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `month` = NEW.`month`;
END;
--> statement-breakpoint
CREATE TRIGGER `budget_months_tombstone` AFTER DELETE ON `budget_months`
BEGIN
  INSERT OR REPLACE INTO `sync_tombstones` (`table_name`, `row_id`, `deleted_at`)
  VALUES ('budget_months', OLD.`month`, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `budget_months_untombstone` AFTER INSERT ON `budget_months`
BEGIN
  DELETE FROM `sync_tombstones` WHERE `table_name` = 'budget_months' AND `row_id` = NEW.`month`;
END;
--> statement-breakpoint
CREATE TRIGGER `settings_updated_insert` AFTER INSERT ON `settings` WHEN NEW.`updated_at` = 0
BEGIN
  UPDATE `settings` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `key` = NEW.`key`;
END;
--> statement-breakpoint
CREATE TRIGGER `settings_updated_update` AFTER UPDATE ON `settings` WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
  UPDATE `settings` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `key` = NEW.`key`;
END;
--> statement-breakpoint
CREATE TRIGGER `transactions_updated_update` AFTER UPDATE ON `transactions` WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
  UPDATE `transactions` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `transactions_tombstone` AFTER DELETE ON `transactions`
BEGIN
  INSERT OR REPLACE INTO `sync_tombstones` (`table_name`, `row_id`, `deleted_at`)
  VALUES ('transactions', OLD.`id`, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `transactions_untombstone` AFTER INSERT ON `transactions`
BEGIN
  DELETE FROM `sync_tombstones` WHERE `table_name` = 'transactions' AND `row_id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `recurring_updated_update` AFTER UPDATE ON `recurring` WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
  UPDATE `recurring` SET `updated_at` = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE `id` = NEW.`id`;
END;
--> statement-breakpoint
CREATE TRIGGER `recurring_tombstone` AFTER DELETE ON `recurring`
BEGIN
  INSERT OR REPLACE INTO `sync_tombstones` (`table_name`, `row_id`, `deleted_at`)
  VALUES ('recurring', OLD.`id`, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `recurring_untombstone` AFTER INSERT ON `recurring`
BEGIN
  DELETE FROM `sync_tombstones` WHERE `table_name` = 'recurring' AND `row_id` = NEW.`id`;
END;
