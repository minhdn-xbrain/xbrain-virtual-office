import { writePlayer, type WorldState } from '../../shared/multiplayer/schema/WorldState';
import { advanceOfficeNpcs, createInitialNpcAgents, reserveNpcChairs, type OfficeNpcAgent } from '../../src/world/engine/officeNpcSimulation';
import { officeMapWithDoor } from '../../src/world/engine/officeDoors';
import { OFFICE_MEETING_DOOR } from '../../src/world/map/officeMapData';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';

type SavedNpc = Omit<OfficeNpcAgent, 'stops' | 'speed'>;

export class RoomNpcs {
  private readonly agents = createInitialNpcAgents();
  private lastStep = 0;
  private lastSave = 0;

  constructor(private readonly sql: SqlStorage, private readonly state: WorldState) {}

  load(): void {
    this.sql.exec('CREATE TABLE IF NOT EXISTS office_npc_runtime (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
    const stored = this.sql.exec<{ payload: string }>('SELECT payload FROM office_npc_runtime WHERE id = 1').toArray()[0];
    if (stored) {
      const saved: SavedNpc[] = JSON.parse(stored.payload);
      for (const agent of this.agents) {
        const value = saved.find((entry) => entry.snapshot.id === agent.snapshot.id);
        if (value) Object.assign(agent, value);
      }
    }
    const occupied = this.occupiedByPlayers();
    reserveNpcChairs(this.agents, occupied);
    this.lastStep = this.lastSave = Date.now();
    this.publish();
  }

  step(now: number): void {
    if (now - this.lastStep < 100) return;
    const elapsed = Math.min(500, now - this.lastStep);
    this.lastStep = now;
    const occupied = this.occupiedByPlayers();
    reserveNpcChairs(this.agents, occupied);
    const closed = this.state.entities.get(OFFICE_MEETING_DOOR.id)?.active === false;
    const map = officeMapWithDoor(closed);
    for (let ms = 0; ms < elapsed; ms += 100) {
      advanceOfficeNpcs(this.agents, occupied, Math.min(100, elapsed - ms) / 1000, now, undefined, map);
    }
    this.publish();
    if (now - this.lastSave >= 2000) this.save(now);
  }

  hasChair(id: string): boolean { return this.agents.some(({ snapshot }) => snapshot.sittingChairId === id); }

  save(now = Date.now()): void {
    const snapshots: SavedNpc[] = this.agents.map(({ stops: _stops, speed: _speed, ...state }) => state);
    this.sql.exec('INSERT OR REPLACE INTO office_npc_runtime VALUES (1, ?)', JSON.stringify(snapshots));
    this.lastSave = now;
  }

  private occupiedByPlayers(): Record<string, string> {
    return Object.fromEntries([...this.state.players].flatMap(([id, player]) =>
      !player.isNpc && player.sittingChairId ? [[player.sittingChairId, id]] : []));
  }

  private publish(): void {
    for (const { snapshot } of this.agents) writePlayer(this.state, snapshot);
  }
}
