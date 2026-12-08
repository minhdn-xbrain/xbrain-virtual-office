import type { SfuOperation, SfuPeers, SfuResult } from '../../../shared/multiplayer/protocol/messages';
import { SFU_CHANNEL, SFU_DELIVERY } from '../../../shared/multiplayer/protocol/version';
import { visualPacket, type VisualPacket } from '../../../shared/multiplayer/types/world';
import { sfuPilotRemaining, SfuVisualBytes, type SfuAdmission } from './SfuPilotLease';
import type { PilotTransportEvent } from '../diagnostics/HybridPilotDiagnostics';
import type { VisualStatePort } from '../../kernel/ports/MultiplayerTransportPort';

function waitFor(
  pc: RTCPeerConnection,
  event: 'icegatheringstatechange' | 'connectionstatechange',
  ready: () => boolean,
) {
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      pc.removeEventListener(event, check);
      error ? reject(error) : resolve();
    };
    const check = () => {
      if (ready()) finish();
      else if (pc.connectionState === 'failed' || pc.connectionState === 'closed')
        finish(new Error('SFU connection closed'));
    };
    const timeout = setTimeout(() => finish(new Error('SFU connection timed out')), 6000);
    pc.addEventListener(event, check);
    check();
  });
}

function waitForChannel(channel: RTCDataChannel): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      channel.removeEventListener('open', opened);
      channel.removeEventListener('close', closed);
      error ? reject(error) : resolve();
    };
    const opened = () => finish();
    const closed = () => finish(new Error('SFU DataChannel closed'));
    const timeout = setTimeout(() => finish(new Error('SFU DataChannel timed out')), 6000);
    channel.addEventListener('open', opened);
    channel.addEventListener('close', closed);
    if (channel.readyState === 'open') opened();
    else if (channel.readyState === 'closed') closed();
  });
}

export class CloudflareSfuTransport implements VisualStatePort {
  private pc?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private wanted = new Map<string, string>();
  private subscriptions = new Map<string, { epoch: string; channel: RTCDataChannel; startedAt: number }>();
  private working = false;
  private online = false;
  private retryAt = 0;
  private hz = 0;
  private admission?: SfuAdmission;
  private leaseTimer?: ReturnType<typeof setTimeout>;
  private bytes?: SfuVisualBytes;

  constructor(
    private readonly signal: (operation: SfuOperation) => Promise<SfuResult>,
    private readonly receive: (id: string, packet: VisualPacket) => void,
    private readonly refresh: () => void,
    private readonly observe?: (kind: PilotTransportEvent) => void,
  ) {}

  get ready(): boolean {
    return this.channel?.readyState === 'open' && this.admitted();
  }
  get connectionState(): string {
    return this.pc?.connectionState ?? (this.hz ? 'idle' : 'disabled');
  }

  start(hz: number, admission?: SfuAdmission): void {
    this.online = true;
    this.admit(hz, admission);
    this.retryAt = 0;
    this.tick();
  }

  update(event: SfuPeers, self: string, admission?: SfuAdmission): void {
    this.admit(event.hz, admission);
    this.wanted = new Map(event.peers.filter((peer) => peer.id !== self).map(({ id, epoch }) => [id, epoch]));
    if (!this.hz) this.closePeer();
    else this.tick();
  }

  tick(now = Date.now()): void {
    if (this.hz && !this.admitted()) this.expire();
    if (!this.online || !this.hz || this.working || now < this.retryAt || typeof RTCPeerConnection === 'undefined')
      return;
    const needsSync =
      this.wanted.size !== this.subscriptions.size ||
      [...this.wanted].some(([id, epoch]) => {
        const subscription = this.subscriptions.get(id);
        return !subscription || subscription.epoch !== epoch || this.subscriptionExpired(subscription, now);
      });
    if (this.pc && (!this.ready || !needsSync)) return;
    this.working = true;
    void (this.pc ? this.synchronize(this.pc) : this.connect())
      .catch(() => {
        if (!this.online || !this.hz) return;
        this.observe?.('transport-failed');
        this.closePeer();
        this.retryAt = Date.now() + 12_000;
        void this.signal({ type: 'stop' }).catch(() => {});
      })
      .finally(() => {
        this.working = false;
      });
  }

  send(packet: VisualPacket): boolean {
    if (!this.ready) {
      if (this.hz && !this.admitted()) this.expire();
      return false;
    }
    if (this.channel!.bufferedAmount > 8_192) {
      this.observe?.('buffer-drop');
      return false;
    }
    try {
      const payload = JSON.stringify(packet);
      if (this.admission !== 'legacy') {
        this.bytes ??= new SfuVisualBytes();
        if (!this.bytes.fits(payload)) {
          this.observe?.('oversizeDropped');
          return false;
        }
      }
      this.channel!.send(payload);
      return true;
    } catch {
      this.observe?.('transport-drop');
      return false;
    }
  }

  close(): void {
    this.online = false;
    this.hz = 0;
    this.admission = undefined;
    this.bytes = undefined;
    clearTimeout(this.leaseTimer);
    this.wanted.clear();
    this.closePeer();
  }

  private async connect(): Promise<void> {
    this.observe?.('negotiate');
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
    this.pc = pc;
    pc.addEventListener('connectionstatechange', () => {
      if (this.pc === pc && ['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
        this.observe?.('transport-failed');
        this.closePeer();
        this.retryAt = Date.now() + 12_000;
        void this.signal({ type: 'stop' }).catch(() => {});
      }
    });
    const { offer } = await this.signal({ type: 'start' });
    if (!offer || this.pc !== pc || !this.admitted()) throw new Error('SFU offer unavailable');
    await pc.setRemoteDescription({ type: 'offer', sdp: offer });
    await pc.setLocalDescription(await pc.createAnswer());
    await waitFor(pc, 'icegatheringstatechange', () => pc.iceGatheringState === 'complete');
    if (this.pc !== pc || !this.admitted()) return;
    await this.signal({ type: 'answer', sdp: pc.localDescription!.sdp });
    await waitFor(pc, 'connectionstatechange', () => pc.connectionState === 'connected');
    if (this.pc !== pc || !this.admitted()) return;
    const { channelId } = await this.signal({ type: 'publish' });
    if (channelId === undefined || this.pc !== pc || !this.admitted()) throw new Error('SFU publication unavailable');
    const channel = pc.createDataChannel(SFU_CHANNEL, { negotiated: true, id: channelId, ...SFU_DELIVERY });
    this.channel = channel;

    channel.addEventListener('close', () => {
      if (this.channel !== channel) return;
      this.observe?.('transport-failed');
      this.closePeer();
      this.retryAt = Date.now() + 12_000;
      void this.signal({ type: 'stop' }).catch(() => {});
    });
    await waitForChannel(channel);
    if (this.pc !== pc || !this.admitted()) return;
    this.observe?.('publish-open');
    this.refresh();
    await this.synchronize(pc);
  }

  private async synchronize(pc: RTCPeerConnection): Promise<void> {
    for (const [id, subscription] of this.subscriptions) {
      if (this.pc !== pc || !this.admitted()) return;
      if (this.wanted.get(id) === subscription.epoch && !this.subscriptionExpired(subscription, Date.now())) continue;
      await this.signal({ type: 'unsubscribe', peerId: id });
      if (this.pc !== pc || this.subscriptions.get(id) !== subscription) return;
      subscription.channel.close();
      this.subscriptions.delete(id);
    }
    for (const [id, epoch] of this.wanted) {
      if (this.pc !== pc || !this.admitted()) return;
      if (this.subscriptions.has(id)) continue;
      const result = await this.signal({ type: 'subscribe', peerId: id }).catch(() => {
        if (this.pc === pc && this.wanted.get(id) === epoch) this.retryAt = Date.now() + 4000;
        return undefined;
      });
      if (!result || this.pc !== pc || !this.admitted()) continue;
      const { channelId } = result;
      if (channelId === undefined || this.pc !== pc) throw new Error('SFU subscription unavailable');
      const channel = pc.createDataChannel(SFU_CHANNEL, { negotiated: true, id: channelId, ...SFU_DELIVERY });
      this.subscriptions.set(id, { epoch, channel, startedAt: Date.now() });
      channel.addEventListener('close', () => {
        if (this.pc === pc) this.tick();
      });
      if (this.observe) {
        const opened = () => {
          if (this.pc === pc && this.subscriptions.get(id)?.channel === channel) this.observe?.('subscription-open');
        };
        if (channel.readyState === 'open') opened();
        else channel.addEventListener('open', opened, { once: true });
      }
      channel.addEventListener('message', ({ data }) => {
        if (
          this.pc !== pc ||
          this.subscriptions.get(id)?.channel !== channel ||
          !this.admitted() ||
          typeof data !== 'string' ||
          data.length > 1024 ||
          this.wanted.get(id) !== epoch
        ) {
          this.observe?.('transport-drop');
          return;
        }
        try {
          const packet = visualPacket.safeParse(JSON.parse(data));
          if (packet.success && packet.data.epoch === epoch) this.receive(id, packet.data);
          else this.observe?.('transport-drop');
        } catch {
          this.observe?.('transport-drop');
        }
      });
    }
  }

  private subscriptionExpired(subscription: { channel: RTCDataChannel; startedAt: number }, now: number): boolean {
    return (
      subscription.channel.readyState === 'closed' ||
      (subscription.channel.readyState === 'connecting' && now - subscription.startedAt > 6000)
    );
  }

  private admitted(): boolean {
    return this.admission === 'legacy' || sfuPilotRemaining(this.admission) > 0;
  }

  private admit(hz: number, admission: SfuAdmission | undefined): void {
    clearTimeout(this.leaseTimer);
    const remaining = admission === 'legacy' ? Infinity : sfuPilotRemaining(admission);
    this.admission = hz && remaining > 0 ? admission : undefined;
    this.hz = this.admission ? hz : 0;
    if (!this.hz) {
      this.closePeer();
      return;
    }
    if (this.admission && this.admission !== 'legacy') {
      const active = this.admission;
      const check = () => {
        if (this.admission !== active) return;
        const delay = sfuPilotRemaining(active);
        if (delay > 0) this.leaseTimer = setTimeout(check, Math.ceil(delay));
        else this.expire();
      };
      this.leaseTimer = setTimeout(check, Math.ceil(remaining));
    }
  }

  private expire(): void {
    clearTimeout(this.leaseTimer);
    this.admission = undefined;
    this.hz = 0;
    this.observe?.('lease-expired');
    this.closePeer();
  }

  private closePeer(): void {
    const pc = this.pc;
    this.channel = undefined;
    this.pc = undefined;
    this.subscriptions.clear();
    pc?.close();
  }
}
