// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_init.sql';
import m0001 from './0001_budget_months.sql';
import m0002 from './0002_budget_months_data.sql';
import m0003 from './0003_recurring.sql';
import m0004 from './0004_spending_groups.sql';
import m0005 from './0005_sync_columns.sql';
import m0006 from './0006_sync_triggers.sql';
import m0007 from './0007_sync_engine.sql';
import m0008 from './0008_sync_outbox.sql';
import m0009 from './0009_debts.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006,
m0007,
m0008,
m0009
    }
  }
  