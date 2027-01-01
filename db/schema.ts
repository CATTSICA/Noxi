import { sqliteTable, integer, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core'
export const changes = sqliteTable(
  'records',
  {
    rev: integer('rev').primaryKey({ autoIncrement: true }),
    owner: text('owner').notNull(),
    k: text('k').notNull(),
    data: text('data').notNull(),
    stamp: integer('stamp').notNull(),
  },
  (t) => [uniqueIndex('owner_key').on(t.owner, t.k), index('owner_rev').on(t.owner, t.rev)],
)

export const translations = sqliteTable(
  'translations',
  {
    owner: text('owner').notNull(),
    key: text('cache_key').notNull(),
    answer: text('answer').notNull(),
    expires: integer('expires').notNull(),
  },
  (t) => [
    uniqueIndex('translation_lookup').on(t.owner, t.key),
    index('translation_expiry').on(t.owner, t.expires),
  ],
)

export const reminders = sqliteTable(
  'reminder_devices',
  {
    device: text('device').primaryKey().notNull(),
    owner: text('owner').notNull(),
    endpoint: text('endpoint').notNull(),
    time: text('time').notNull(),
    zone: text('zone').notNull(),
    sent: text('sent').notNull(),
    checked: integer('checked').notNull(),
    failed: integer('failed').notNull(),
  },
  (t) => [
    uniqueIndex('reminder_endpoint').on(t.endpoint),
    index('reminder_owner').on(t.owner),
  ],
)

// One row per trigger, even before anyone has enabled notifications.
export const scheduler = sqliteTable('reminder_scheduler', {
  trigger: text('trigger').primaryKey().notNull(),
  lastRun: integer('last_run').notNull(),
})
