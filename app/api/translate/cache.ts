import {
  digest,
  requestTranslation,
  translationKey,
  validAnswer,
  type Translation,
} from '../../translation'

// Keep transient provider answers outside the user's synced study records.
export async function lookup(
  db: D1Database | undefined,
  owner: string,
  q: string,
  reverse: boolean,
  request = requestTranslation,
) {
  const key = await digest(translationKey(q, reverse))
  if (db) {
    try {
      const row = await db
        .prepare(
          'SELECT answer, expires FROM translations WHERE owner=? AND cache_key=? AND expires>?',
        )
        .bind(owner, key, Date.now())
        .first<Translation>()
      if (row && validAnswer(row.answer)) return row
    } catch {
      // A storage outage should not prevent a lookup.
    }
  }
  const result = await request(q, reverse)
  if (db) {
    try {
      await db.batch([
        db.prepare('DELETE FROM translations WHERE owner=? AND expires<=?').bind(owner, Date.now()),
        db
          .prepare(
            'INSERT OR REPLACE INTO translations (owner,cache_key,answer,expires) VALUES (?,?,?,?)',
          )
          .bind(owner, key, result.answer, result.expires),
      ])
    } catch {
      // Return the valid translation even when the cache is full.
    }
  }
  return result
}
