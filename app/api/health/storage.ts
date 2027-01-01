export async function fileStorage(bucket: R2Bucket, owner: string) {
  const prefix = 'library/' + encodeURIComponent(owner) + '/'
  let cursor: string | undefined
  let texts = 0, covers = 0, textBytes = 0, coverBytes = 0
  for (;;) {
    const page = await bucket.list({ prefix, cursor, limit: 1000 })
    for (const object of page.objects) {
      if (object.key.endsWith('.txt')) {
        texts++
        textBytes += object.size
      } else if (object.key.endsWith('.jpg')) {
        covers++
        coverBytes += object.size
      }
    }
    if (!page.truncated) break
    if (!page.cursor || page.cursor === cursor) throw Error('Incomplete file listing')
    cursor = page.cursor
  }
  return { texts, covers, textBytes, coverBytes }
}

export async function storageReport(db: D1Database | undefined, bucket: R2Bucket | undefined, owner: string) {
  async function measure(sql: string) {
    if (!db) return null
    try {
      return await db.prepare(sql).bind(owner).first<{ entries: number; bytes: number }>()
    } catch {
      return null
    }
  }
  // Payload sizes exclude storage engine overhead, indexes and other accounts.
  const [library, records, translations] = await Promise.all([
    bucket ? fileStorage(bucket, owner).catch(() => null) : null,
    measure(`SELECT COUNT(*) AS entries, COALESCE(SUM(length(CAST(data AS BLOB))),0) AS bytes
        FROM records WHERE owner=? AND data <> 'null'`),
    measure(`SELECT COUNT(*) AS entries, COALESCE(SUM(length(CAST(answer AS BLOB))),0) AS bytes
        FROM translations WHERE owner=?`),
  ])
  return { library, records, translations, checkedAt: Date.now() }
}
export type StorageReport = Awaited<ReturnType<typeof storageReport>>
