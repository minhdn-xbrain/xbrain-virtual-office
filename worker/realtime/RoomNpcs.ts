import { writePlayer, type WorldState } from '../../shared/multiplayer/schema/WorldState';
import {
  advanceOfficeNpcs,
  createInitialNpcAgents,
  reserveNpcChairs,
  type OfficeNpcAgent,
} from '../../src/world/engine/officeNpcSimulation';
import { officeMapWithDoor } from '../../src/world/engine/officeDoors';
import { OFFICE_MEETING_DOOR } from '../../src/world/map/officeMapData';

type SavedNpc = Omit<OfficeNpcAgent, 'stops' | 'speed'>;
const MOVEMENT_STEP_MS = 50;
const MAX_ELAPSED_MS = 400;
const SAVE_INTERVAL_MS = 30_000;

export class RoomNpcs {
  private agents: OfficeNpcAgent[] = [];
  private lastStep = 0;
  private lastSave = 0;
  private remainder = 0;

  private readonly sql: SqlStorage;

  constructor(
    private readonly storage: DurableObjectStorage,
    private readonly state: WorldState,
  ) {
    this.sql = storage.sql;
  }

  load(): void {
    this.sql.exec('CREATE TABLE IF NOT EXISTS office_npc_runtime (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS office_npc_settings (id INTEGER PRIMARY KEY, enabled INTEGER NOT NULL)');
    const stored = this.sql
      .exec<{ enabled: number }>('SELECT enabled FROM office_npc_settings WHERE id = 1')
      .toArray()[0];
    this.state.npcEnabled = stored?.enabled !== 0;
    if (this.state.npcEnabled) this.restore();
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.state.npcEnabled) return;
    this.storage.transactionSync(() => {
      this.sql.exec('INSERT OR REPLACE INTO office_npc_settings VALUES (1, ?)', Number(enabled));
      // Re-enable from the permanent routines and current room seat reservations.
      if (!enabled) this.sql.exec('DELETE FROM office_npc_runtime WHERE id = 1');
    });
    this.state.npcEnabled = enabled;
    if (enabled) this.restore();
    else {
      for (const { snapshot } of this.agents) this.state.players.delete(snapshot.id);
      this.agents = [];
    }
  }

  private restore(): void {
    this.agents = createInitialNpcAgents();
    const stored = this.sql
      .exec<{ payload: string }>('SELECT payload FROM office_npc_runtime WHERE id = 1')
      .toArray()[0];
    if (stored) {
      const saved: SavedNpc[] = JSON.parse(stored.payload);
      for (const agent of this.agents) {
        const value = saved.find((entry) => entry.snapshot.id === agent.snapshot.id);
        if (value) Object.assign(agent, value);
      }
    }
    reserveNpcChairs(this.agents, this.occupiedByPlayers(), this.navigationMap());
    this.resetClock();
    this.lastSave = Date.now();
    this.publish();
  }

  resetClock(now = Date.now()): void {
    this.lastStep = now;
    this.remainder = 0;
  }

  step(now: number): void {
    if (!this.state.npcEnabled) return;
    this.remainder += Math.min(MAX_ELAPSED_MS, Math.max(0, now - this.lastStep));
    this.lastStep = now;
    if (this.remainder < MOVEMENT_STEP_MS) return;

    const occupied = this.occupiedByPlayers();
    const map = this.navigationMap();
    reserveNpcChairs(this.agents, occupied, map);
    while (this.remainder >= MOVEMENT_STEP_MS) {
      this.remainder -= MOVEMENT_STEP_MS;
      advanceOfficeNpcs(this.agents, occupied, MOVEMENT_STEP_MS / 1000, now, undefined, map);
    }
    this.publish();
    if (now - this.lastSave >= SAVE_INTERVAL_MS) this.save(now);
  }

  hasChair(id: string): boolean {
    return this.agents.some(({ snapshot }) => snapshot.sittingChairId === id);
  }

  save(now = Date.now()): void {
    if (!this.state.npcEnabled) return;
    const snapshots: SavedNpc[] = this.agents.map(({ stops: _stops, speed: _speed, ...state }) => state);
    this.sql.exec('INSERT OR REPLACE INTO office_npc_runtime VALUES (1, ?)', JSON.stringify(snapshots));
    this.lastSave = now;
  }

  private navigationMap() {
    return officeMapWithDoor(this.state.entities.get(OFFICE_MEETING_DOOR.id)?.active === false);
  }

  private occupiedByPlayers(): Record<string, string> {
    const occupied: Record<string, string> = Object.create(null);
    for (const [id, player] of this.state.players) {
      if (!player.isNpc && player.sittingChairId) occupied[player.sittingChairId] = id;
    }
    return occupied;
  }

  private publish(): void {
    for (const { snapshot } of this.agents) writePlayer(this.state, snapshot);
  }
}
