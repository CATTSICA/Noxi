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
