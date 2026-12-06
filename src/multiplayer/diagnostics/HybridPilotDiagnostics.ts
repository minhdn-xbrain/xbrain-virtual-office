import type { NetworkPlayerSnapshot } from '../../kernel/types/world';

export type PilotSource = 'websocket' | 'sfu';
type PilotMode = 'hybrid' | 'ws-only';
type PilotConfig = { mode: PilotMode; bufferMs?: number };
export type PilotTransportEvent =
  | 'negotiate'
  | 'publish-open'
  | 'transport-failed'
  | 'subscription-open'
  | 'transport-drop'
  | 'buffer-drop'
  | 'lease-expired'
  | 'oversizeDropped';
type Event = {
  kind: PilotTransportEvent | 'first-accepted' | 'remote-draw' | 'pose-accepted';
  tMs: number;
  serial?: number;
  peer?: number;
  source?: PilotSource;
  seq?: number;
  ageMs?: number;
  deltaMeters?: number;
  transition?: 'stale' | 'authority' | 'visual';
};
export type PilotSample = {
  source: PilotSource;
  seq: number;
  arrivedAt: number;
  generation: number;
  stale: boolean;
};

const EVENT_LIMIT = 512;
const PEER_LIMIT = 32;
const KEY = 'xbrain:qa:hybrid-v1';
const PREVIEW = 'develop-xbrain-virtual-office.dangnhatminh09032002.workers.dev';
const recordedPoses = new WeakMap<NetworkPlayerSnapshot, () => void>();
let browserCapture = false;

export function pilotCaptureAvailable(): boolean {
  return browserCapture;
}

/** Called only from a real mesh draw callback; not a presentation/display timestamp. */
export function recordPilotDraw(pose: NetworkPlayerSnapshot): void {
  recordedPoses.get(pose)?.();
}

export function parsePilotConfig(host: string, raw: string | null): PilotConfig | undefined {
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== PREVIEW) return;
  if (!raw || raw.length > 160) return;
  try {
    const config = JSON.parse(raw);
    if (config?.capture !== true || (config.mode !== 'hybrid' && config.mode !== 'ws-only')) return;
    const bufferMs = config.bufferMs;
    if (bufferMs !== undefined && (!Number.isInteger(bufferMs) || bufferMs < 0 || bufferMs > 500)) return;
    return { mode: config.mode, bufferMs };
  } catch {
    return;
  }
}

declare global {
  interface Window {
    __XBRAIN_HYBRID_QA_PEER_SLOT__?: (knownActorId: string) => number | undefined;
    __XBRAIN_HYBRID_QA__?: () => ReturnType<HybridPilotDiagnostics['inspect']>;
  }
}

export function browserHybridPilot(): HybridPilotDiagnostics | undefined {
  if (typeof window === 'undefined') return;
  try {
    const config = parsePilotConfig(window.location.hostname, window.sessionStorage.getItem(KEY));
    if (!config) return;
    const capture = new HybridPilotDiagnostics(config);
    window.__XBRAIN_HYBRID_QA__ = () => capture.inspect();
    window.__XBRAIN_HYBRID_QA_PEER_SLOT__ = (knownActorId) => capture.peerSlot(knownActorId);
    browserCapture = true;
    return capture;
  } catch {
    // Access to sessionStorage may be disabled. Ordinary behavior is unchanged.
    return;
  }
}

type Peer = {
  slot: number;
  acceptedGeneration?: number;
  lastPosition?: { x: number; z: number; generation: number };
  lastDraw?: {
    sample: PilotSample;
    x: number;
    z: number;
    tMs: number;
  };
};

export class HybridPilotDiagnostics {
  private events: Event[] = [];
  private next = 0;
  private serial = 0;
  private peers = new Map<string, Peer>();
  private peerIdsBySlot: string[] = [];
  private counts: Partial<Record<PilotTransportEvent | 'accepted' | 'rejected' | 'draw' | 'staleFallback', number>> =
    {};

  constructor(
    readonly config: PilotConfig,
    private readonly now = () => performance.now(),
  ) {}

  reset(): void {
    this.events = [];
    this.next = 0;
    this.peers.clear();
    this.peerIdsBySlot = [];
    this.counts = {};
  }

  arrive(): number {
    return this.now();
  }

  transport(kind: PilotTransportEvent): void {
    this.count(kind);
    this.event({ kind, tMs: this.now() });
  }

  received(id: string, accepted: boolean, generation: number, seq: number): void {
    this.count(accepted ? 'accepted' : 'rejected');
    if (!accepted) return;
    const peer = this.peer(id);
    if (!peer) return;
    this.event({ kind: 'pose-accepted', source: 'sfu', tMs: this.now(), peer: peer.slot, seq });
    if (peer.acceptedGeneration === generation) return;
    peer.acceptedGeneration = generation;
    this.event({ kind: 'first-accepted', tMs: this.now(), peer: peer.slot, seq });
  }

  checkpoint(id: string, seq: number): void {
    const peer = this.peer(id);
    if (peer) this.event({ kind: 'pose-accepted', source: 'websocket', tMs: this.now(), peer: peer.slot, seq });
  }

  selected(pose: NetworkPlayerSnapshot, sample: PilotSample): void {
    if (pose.isNpc) return;
    const peer = this.peer(pose.id);
    if (!peer) return;
    recordedPoses.set(pose, () => this.draw(peer, sample, pose.x, pose.z));
  }

  peerSlot(knownActorId: string): number | undefined {
    return this.peers.get(knownActorId)?.slot;
  }

  inspect() {
    return {
      mode: this.config.mode,
      bufferMs: this.config.bufferMs ?? null,
      counters: { ...this.counts },
      events: [...this.events.slice(this.next), ...this.events.slice(0, this.next)].map((event) => ({ ...event })),
    };
  }

  private peer(id: string): Peer | undefined {
    const existing = this.peers.get(id);
    if (existing || this.peers.size >= PEER_LIMIT) return existing;
    const peer: Peer = { slot: this.peers.size + 1 };
    this.peers.set(id, peer);
    this.peerIdsBySlot.push(id);
    return peer;
  }

  private draw(peer: Peer, sample: PilotSample, x: number, z: number): void {
    if (peer !== this.peers.get(this.peerIdsBySlot[peer.slot - 1])) return;
    const tMs = this.now();
    const last = peer.lastDraw;
    const sameEpoch = last?.sample.generation === sample.generation;
    const changed = sameEpoch && last.sample.source !== sample.source;
    const transition = changed
      ? sample.source === 'sfu'
        ? 'visual'
        : sample.stale
          ? 'stale'
          : 'authority'
      : undefined;
    const previous = peer.lastPosition;
    peer.lastPosition = { x, z, generation: sample.generation };
    const delta = previous?.generation === sample.generation ? Math.hypot(previous.x - x, previous.z - z) : 0;
    const due =
      !sameEpoch ||
      changed ||
      (tMs - last.tMs >= 50 && (Math.hypot(last.x - x, last.z - z) >= 0.01 || last.sample.seq !== sample.seq));
    if (!due) return;
    if (transition === 'stale') this.count('staleFallback');
    this.count('draw');
    this.event({
      kind: 'remote-draw',
      peer: peer.slot,
      tMs,
      source: sample.source,
      seq: sample.seq,
      ageMs: Math.max(0, tMs - sample.arrivedAt),
      deltaMeters: delta,
      transition,
    });
    peer.lastDraw = { sample, x, z, tMs };
  }

  private count(key: keyof HybridPilotDiagnostics['counts']): void {
    this.counts[key] = (this.counts[key] ?? 0) + 1;
  }

  private event(event: Event): void {
    this.events[this.next] = { ...event, serial: ++this.serial };
    this.next = (this.next + 1) % EVENT_LIMIT;
  }
}
