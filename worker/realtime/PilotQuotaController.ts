import { MAX_SFU_PILOT_ACTORS } from './sfu/PilotPolicy';

const LEASE_MS = 60_000;
const ESTIMATED_PACKET_BYTES = 512;

/** Reserves a conservative room-level estimate in UTC minute windows. */
export class PilotQuotaController {
  private readonly budget: number;
  private lease?: { minute: number; hz: number };

  constructor(
    private readonly sql: SqlStorage,
    budget: string | undefined,
  ) {
    const requested = Number(budget);
    this.budget = Number.isSafeInteger(requested) && requested > 0 ? requested : 0;
  }

  rate(playerCount: number, capHz: 20 | 40, now = Date.now()): number {
    if (this.budget === 0 || playerCount < 2 || playerCount > MAX_SFU_PILOT_ACTORS) return 0;
    const minute = Math.floor(now / LEASE_MS);
    if (this.lease?.minute === minute) return Math.min(capHz, this.lease.hz);
    const day = Math.floor(minute / 1440);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sfu_pilot_budget (
      minute INTEGER PRIMARY KEY, day INTEGER NOT NULL, bytes INTEGER NOT NULL, hz INTEGER NOT NULL
    )`);
    this.sql.exec('DELETE FROM sfu_pilot_budget WHERE day < ?', day);
    const [{ used }] = this.sql
      .exec<{ used: number }>('SELECT COALESCE(SUM(bytes), 0) AS used FROM sfu_pilot_budget WHERE day = ?', day)
      .toArray();
    const existing = this.sql
      .exec<{ hz: number }>('SELECT hz FROM sfu_pilot_budget WHERE minute = ?', minute)
      .toArray()[0];
    if (existing) {
      const hz = used <= this.budget ? Math.min(capHz, existing.hz) : 0;
      this.lease = { minute, hz };
      return hz;
    }
    const bytesPerHz = ESTIMATED_PACKET_BYTES * (LEASE_MS / 1000) * MAX_SFU_PILOT_ACTORS * (MAX_SFU_PILOT_ACTORS - 1);
    const hz = [40, 20, 0].find((rate) => rate <= capHz && used + rate * bytesPerHz <= this.budget) ?? 0;
    this.sql.exec('INSERT INTO sfu_pilot_budget VALUES (?, ?, ?, ?)', minute, day, hz * bytesPerHz, hz);
    this.lease = { minute, hz };
    return hz;
  }
}
