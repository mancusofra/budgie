-- Sync outbox: every local write to a synced table becomes a row of
-- sync_outbox, while sync is on (sync_state.recording = '1') and the write is
-- not the engine applying another device's change (sync_state.applying).
-- Generated from src/sync/tables.ts; a test checks the columns match.
-- Only shared settings are recorded (see SHARED_SETTINGS).
CREATE TRIGGER `accounts_outbox_insert` AFTER INSERT ON `accounts`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('accounts', NEW.`id`, 'upsert', NULL, json_object('id', NEW.`id`, 'name', NEW.`name`, 'currency', NEW.`currency`, 'initial_balance', NEW.`initial_balance`, 'icon', NEW.`icon`, 'color', NEW.`color`, 'sort_order', NEW.`sort_order`, 'archived', NEW.`archived`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `accounts_outbox_update` AFTER UPDATE ON `accounts`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('accounts', NEW.`id`, 'upsert', json_array(CASE WHEN OLD.`id` IS NOT NEW.`id` THEN 'id' END, CASE WHEN OLD.`name` IS NOT NEW.`name` THEN 'name' END, CASE WHEN OLD.`currency` IS NOT NEW.`currency` THEN 'currency' END, CASE WHEN OLD.`initial_balance` IS NOT NEW.`initial_balance` THEN 'initial_balance' END, CASE WHEN OLD.`icon` IS NOT NEW.`icon` THEN 'icon' END, CASE WHEN OLD.`color` IS NOT NEW.`color` THEN 'color' END, CASE WHEN OLD.`sort_order` IS NOT NEW.`sort_order` THEN 'sort_order' END, CASE WHEN OLD.`archived` IS NOT NEW.`archived` THEN 'archived' END, CASE WHEN OLD.`created_at` IS NOT NEW.`created_at` THEN 'created_at' END), json_object('id', NEW.`id`, 'name', NEW.`name`, 'currency', NEW.`currency`, 'initial_balance', NEW.`initial_balance`, 'icon', NEW.`icon`, 'color', NEW.`color`, 'sort_order', NEW.`sort_order`, 'archived', NEW.`archived`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `accounts_outbox_delete` AFTER DELETE ON `accounts`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('accounts', OLD.`id`, 'delete', NULL, NULL, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `categories_outbox_insert` AFTER INSERT ON `categories`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('categories', NEW.`id`, 'upsert', NULL, json_object('id', NEW.`id`, 'name', NEW.`name`, 'type', NEW.`type`, 'spending_group', NEW.`spending_group`, 'icon', NEW.`icon`, 'color', NEW.`color`, 'sort_order', NEW.`sort_order`, 'archived', NEW.`archived`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `categories_outbox_update` AFTER UPDATE ON `categories`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('categories', NEW.`id`, 'upsert', json_array(CASE WHEN OLD.`id` IS NOT NEW.`id` THEN 'id' END, CASE WHEN OLD.`name` IS NOT NEW.`name` THEN 'name' END, CASE WHEN OLD.`type` IS NOT NEW.`type` THEN 'type' END, CASE WHEN OLD.`spending_group` IS NOT NEW.`spending_group` THEN 'spending_group' END, CASE WHEN OLD.`icon` IS NOT NEW.`icon` THEN 'icon' END, CASE WHEN OLD.`color` IS NOT NEW.`color` THEN 'color' END, CASE WHEN OLD.`sort_order` IS NOT NEW.`sort_order` THEN 'sort_order' END, CASE WHEN OLD.`archived` IS NOT NEW.`archived` THEN 'archived' END, CASE WHEN OLD.`created_at` IS NOT NEW.`created_at` THEN 'created_at' END), json_object('id', NEW.`id`, 'name', NEW.`name`, 'type', NEW.`type`, 'spending_group', NEW.`spending_group`, 'icon', NEW.`icon`, 'color', NEW.`color`, 'sort_order', NEW.`sort_order`, 'archived', NEW.`archived`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `categories_outbox_delete` AFTER DELETE ON `categories`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('categories', OLD.`id`, 'delete', NULL, NULL, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `recurring_outbox_insert` AFTER INSERT ON `recurring`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('recurring', NEW.`id`, 'upsert', NULL, json_object('id', NEW.`id`, 'type', NEW.`type`, 'amount', NEW.`amount`, 'account_id', NEW.`account_id`, 'category_id', NEW.`category_id`, 'to_account_id', NEW.`to_account_id`, 'to_amount', NEW.`to_amount`, 'note', NEW.`note`, 'frequency', NEW.`frequency`, 'interval', NEW.`interval`, 'start_date', NEW.`start_date`, 'end_date', NEW.`end_date`, 'count', NEW.`count`, 'paused', NEW.`paused`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `recurring_outbox_update` AFTER UPDATE ON `recurring`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('recurring', NEW.`id`, 'upsert', json_array(CASE WHEN OLD.`id` IS NOT NEW.`id` THEN 'id' END, CASE WHEN OLD.`type` IS NOT NEW.`type` THEN 'type' END, CASE WHEN OLD.`amount` IS NOT NEW.`amount` THEN 'amount' END, CASE WHEN OLD.`account_id` IS NOT NEW.`account_id` THEN 'account_id' END, CASE WHEN OLD.`category_id` IS NOT NEW.`category_id` THEN 'category_id' END, CASE WHEN OLD.`to_account_id` IS NOT NEW.`to_account_id` THEN 'to_account_id' END, CASE WHEN OLD.`to_amount` IS NOT NEW.`to_amount` THEN 'to_amount' END, CASE WHEN OLD.`note` IS NOT NEW.`note` THEN 'note' END, CASE WHEN OLD.`frequency` IS NOT NEW.`frequency` THEN 'frequency' END, CASE WHEN OLD.`interval` IS NOT NEW.`interval` THEN 'interval' END, CASE WHEN OLD.`start_date` IS NOT NEW.`start_date` THEN 'start_date' END, CASE WHEN OLD.`end_date` IS NOT NEW.`end_date` THEN 'end_date' END, CASE WHEN OLD.`count` IS NOT NEW.`count` THEN 'count' END, CASE WHEN OLD.`paused` IS NOT NEW.`paused` THEN 'paused' END, CASE WHEN OLD.`created_at` IS NOT NEW.`created_at` THEN 'created_at' END), json_object('id', NEW.`id`, 'type', NEW.`type`, 'amount', NEW.`amount`, 'account_id', NEW.`account_id`, 'category_id', NEW.`category_id`, 'to_account_id', NEW.`to_account_id`, 'to_amount', NEW.`to_amount`, 'note', NEW.`note`, 'frequency', NEW.`frequency`, 'interval', NEW.`interval`, 'start_date', NEW.`start_date`, 'end_date', NEW.`end_date`, 'count', NEW.`count`, 'paused', NEW.`paused`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `recurring_outbox_delete` AFTER DELETE ON `recurring`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('recurring', OLD.`id`, 'delete', NULL, NULL, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `transactions_outbox_insert` AFTER INSERT ON `transactions`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('transactions', NEW.`id`, 'upsert', NULL, json_object('id', NEW.`id`, 'type', NEW.`type`, 'amount', NEW.`amount`, 'account_id', NEW.`account_id`, 'to_account_id', NEW.`to_account_id`, 'to_amount', NEW.`to_amount`, 'category_id', NEW.`category_id`, 'date', NEW.`date`, 'note', NEW.`note`, 'recurring_id', NEW.`recurring_id`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `transactions_outbox_update` AFTER UPDATE ON `transactions`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('transactions', NEW.`id`, 'upsert', json_array(CASE WHEN OLD.`id` IS NOT NEW.`id` THEN 'id' END, CASE WHEN OLD.`type` IS NOT NEW.`type` THEN 'type' END, CASE WHEN OLD.`amount` IS NOT NEW.`amount` THEN 'amount' END, CASE WHEN OLD.`account_id` IS NOT NEW.`account_id` THEN 'account_id' END, CASE WHEN OLD.`to_account_id` IS NOT NEW.`to_account_id` THEN 'to_account_id' END, CASE WHEN OLD.`to_amount` IS NOT NEW.`to_amount` THEN 'to_amount' END, CASE WHEN OLD.`category_id` IS NOT NEW.`category_id` THEN 'category_id' END, CASE WHEN OLD.`date` IS NOT NEW.`date` THEN 'date' END, CASE WHEN OLD.`note` IS NOT NEW.`note` THEN 'note' END, CASE WHEN OLD.`recurring_id` IS NOT NEW.`recurring_id` THEN 'recurring_id' END, CASE WHEN OLD.`created_at` IS NOT NEW.`created_at` THEN 'created_at' END), json_object('id', NEW.`id`, 'type', NEW.`type`, 'amount', NEW.`amount`, 'account_id', NEW.`account_id`, 'to_account_id', NEW.`to_account_id`, 'to_amount', NEW.`to_amount`, 'category_id', NEW.`category_id`, 'date', NEW.`date`, 'note', NEW.`note`, 'recurring_id', NEW.`recurring_id`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `transactions_outbox_delete` AFTER DELETE ON `transactions`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('transactions', OLD.`id`, 'delete', NULL, NULL, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `budget_months_outbox_insert` AFTER INSERT ON `budget_months`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('budget_months', NEW.`month`, 'upsert', NULL, json_object('month', NEW.`month`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `budget_months_outbox_update` AFTER UPDATE ON `budget_months`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('budget_months', NEW.`month`, 'upsert', json_array(CASE WHEN OLD.`month` IS NOT NEW.`month` THEN 'month' END, CASE WHEN OLD.`created_at` IS NOT NEW.`created_at` THEN 'created_at' END), json_object('month', NEW.`month`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `budget_months_outbox_delete` AFTER DELETE ON `budget_months`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('budget_months', OLD.`month`, 'delete', NULL, NULL, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `budgets_outbox_insert` AFTER INSERT ON `budgets`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('budgets', NEW.`id`, 'upsert', NULL, json_object('id', NEW.`id`, 'category_id', NEW.`category_id`, 'amount', NEW.`amount`, 'period', NEW.`period`, 'month', NEW.`month`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `budgets_outbox_update` AFTER UPDATE ON `budgets`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('budgets', NEW.`id`, 'upsert', json_array(CASE WHEN OLD.`id` IS NOT NEW.`id` THEN 'id' END, CASE WHEN OLD.`category_id` IS NOT NEW.`category_id` THEN 'category_id' END, CASE WHEN OLD.`amount` IS NOT NEW.`amount` THEN 'amount' END, CASE WHEN OLD.`period` IS NOT NEW.`period` THEN 'period' END, CASE WHEN OLD.`month` IS NOT NEW.`month` THEN 'month' END, CASE WHEN OLD.`created_at` IS NOT NEW.`created_at` THEN 'created_at' END), json_object('id', NEW.`id`, 'category_id', NEW.`category_id`, 'amount', NEW.`amount`, 'period', NEW.`period`, 'month', NEW.`month`, 'created_at', NEW.`created_at`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `budgets_outbox_delete` AFTER DELETE ON `budgets`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('budgets', OLD.`id`, 'delete', NULL, NULL, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `settings_outbox_insert` AFTER INSERT ON `settings`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL AND NEW.`key` IN ('currency', 'weekStart', 'monthStartDay', 'groupsEnabled', 'groupShares', 'referenceIncome')
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('settings', NEW.`key`, 'upsert', NULL, json_object('key', NEW.`key`, 'value', NEW.`value`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `settings_outbox_update` AFTER UPDATE ON `settings`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL AND NEW.`key` IN ('currency', 'weekStart', 'monthStartDay', 'groupsEnabled', 'groupShares', 'referenceIncome')
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('settings', NEW.`key`, 'upsert', json_array(CASE WHEN OLD.`key` IS NOT NEW.`key` THEN 'key' END, CASE WHEN OLD.`value` IS NOT NEW.`value` THEN 'value' END), json_object('key', NEW.`key`, 'value', NEW.`value`, 'updated_at', NEW.`updated_at`), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
--> statement-breakpoint
CREATE TRIGGER `settings_outbox_delete` AFTER DELETE ON `settings`
WHEN (SELECT `value` FROM `sync_state` WHERE `key` = 'recording') = '1' AND (SELECT `value` FROM `sync_state` WHERE `key` = 'applying') IS NULL AND OLD.`key` IN ('currency', 'weekStart', 'monthStartDay', 'groupsEnabled', 'groupShares', 'referenceIncome')
BEGIN
  INSERT INTO `sync_outbox` (`table_name`, `row_id`, `op`, `fields`, `data`, `changed_at`)
  VALUES ('settings', OLD.`key`, 'delete', NULL, NULL, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
END;
