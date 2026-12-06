export function privateProfileNoticeWrites(
  db: D1Database,
  players: readonly string[],
  revision: number,
  now: number,
): D1PreparedStatement[] {
  return [...new Set(players)].map((id) =>
    db
      .prepare('INSERT INTO private_profile_outbox (player_id, revision, created_at) VALUES (?, ?, ?)')
      .bind(id, revision, now),
  );
}

export async function flushPrivateProfileOutbox(
  db: D1Database,
  notify: (playerId: string, revision: number) => Promise<void>,
) {
  const notices = await db
    .prepare(
      `SELECT player_id, revision FROM private_profile_outbox
    ORDER BY created_at, revision LIMIT 100`,
    )
    .all<{ player_id: string; revision: number }>();
  const grouped = new Map<string, number[]>();
  for (const notice of notices.results) {
    const current = grouped.get(notice.player_id) ?? [];
    current.push(notice.revision);
    grouped.set(notice.player_id, current);
  }
  for (const [playerId, revisions] of grouped) {
    try {
      const revision = Math.max(...revisions);
      // The room receives only an actor identifier and a revision, never message or asset content.
      await notify(playerId, revision);
      await db
        .prepare('DELETE FROM private_profile_outbox WHERE player_id = ? AND revision <= ?')
        .bind(playerId, revision)
        .run();
    } catch {
      // Keep retryable events. The room deduplicates revisions if delivery succeeded before deletion failed.
      console.warn('Undelivered private profile invalidation', { revision: Math.max(...revisions) });
    }
  }
}
