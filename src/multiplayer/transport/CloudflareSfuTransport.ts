import type { SfuOperation, SfuPeers, SfuResult } from '../../../shared/multiplayer/protocol/messages';
import { SFU_CHANNEL, SFU_DELIVERY } from '../../../shared/multiplayer/protocol/version';
import { visualPacket, type VisualPacket } from '../../../shared/multiplayer/types/world';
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

  constructor(
    private readonly signal: (operation: SfuOperation) => Promise<SfuResult>,
    private readonly receive: (id: string, packet: VisualPacket) => void,
    private readonly refresh: () => void,
  ) {}

  get ready(): boolean {
    return this.channel?.readyState === 'open';
  }
  get connectionState(): string {
    return this.pc?.connectionState ?? (this.hz ? 'idle' : 'disabled');
  }

  start(hz: number): void {
    this.online = true;
    this.hz = hz;
    this.retryAt = 0;
    this.tick();
  }

  update(event: SfuPeers, self: string): void {
    this.hz = event.hz;
    this.wanted = new Map(event.peers.filter((peer) => peer.id !== self).map(({ id, epoch }) => [id, epoch]));
    if (!this.hz) this.closePeer();
    else this.tick();
  }

  tick(now = Date.now()): void {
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
        this.closePeer();
        this.retryAt = Date.now() + 12_000;
        void this.signal({ type: 'stop' }).catch(() => {});
      })
      .finally(() => {
        this.working = false;
      });
  }

  send(packet: VisualPacket): boolean {
    if (!this.ready || this.channel!.bufferedAmount > 8_192) return false;
    try {
      this.channel!.send(JSON.stringify(packet));
      return true;
    } catch {
      return false;
    }
  }

  close(): void {
    this.online = false;
    this.hz = 0;
    this.wanted.clear();
    this.closePeer();
  }

  private async connect(): Promise<void> {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
    this.pc = pc;
    pc.addEventListener('connectionstatechange', () => {
      if (this.pc === pc && ['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
        this.closePeer();
        this.retryAt = Date.now() + 12_000;
        void this.signal({ type: 'stop' }).catch(() => {});
      }
    });
    const { offer } = await this.signal({ type: 'start' });
    if (!offer || this.pc !== pc) throw new Error('SFU offer unavailable');
    await pc.setRemoteDescription({ type: 'offer', sdp: offer });
    await pc.setLocalDescription(await pc.createAnswer());
    await waitFor(pc, 'icegatheringstatechange', () => pc.iceGatheringState === 'complete');
    await this.signal({ type: 'answer', sdp: pc.localDescription!.sdp });
    await waitFor(pc, 'connectionstatechange', () => pc.connectionState === 'connected');
    const { channelId } = await this.signal({ type: 'publish' });
    if (channelId === undefined || this.pc !== pc) throw new Error('SFU publication unavailable');
    const channel = pc.createDataChannel(SFU_CHANNEL, { negotiated: true, id: channelId, ...SFU_DELIVERY });
    this.channel = channel;

    channel.addEventListener('close', () => {
      if (this.channel !== channel) return;
      this.closePeer();
      this.retryAt = Date.now() + 12_000;
      void this.signal({ type: 'stop' }).catch(() => {});
    });
    await waitForChannel(channel);
    if (this.pc !== pc) return;
    this.refresh();
    await this.synchronize(pc);
  }

  private async synchronize(pc: RTCPeerConnection): Promise<void> {
    for (const [id, subscription] of this.subscriptions) {
      if (this.wanted.get(id) === subscription.epoch && !this.subscriptionExpired(subscription, Date.now())) continue;
      await this.signal({ type: 'unsubscribe', peerId: id });
      subscription.channel.close();
      this.subscriptions.delete(id);
    }
    for (const [id, epoch] of this.wanted) {
      if (this.subscriptions.has(id)) continue;
      const result = await this.signal({ type: 'subscribe', peerId: id }).catch(() => {
        if (this.pc === pc && this.wanted.get(id) === epoch) this.retryAt = Date.now() + 4000;
        return undefined;
      });
      if (!result || this.pc !== pc) continue;
      const { channelId } = result;
      if (channelId === undefined || this.pc !== pc) throw new Error('SFU subscription unavailable');
      const channel = pc.createDataChannel(SFU_CHANNEL, { negotiated: true, id: channelId, ...SFU_DELIVERY });
      this.subscriptions.set(id, { epoch, channel, startedAt: Date.now() });
      channel.addEventListener('close', () => {
        if (this.pc === pc) this.tick();
      });
      channel.addEventListener('message', ({ data }) => {
        if (typeof data !== 'string' || data.length > 1024 || this.wanted.get(id) !== epoch) return;
        try {
          const packet = visualPacket.safeParse(JSON.parse(data));
          if (packet.success && packet.data.epoch === epoch) this.receive(id, packet.data);
        } catch {
          // A malformed visual packet is replaceable.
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

  private closePeer(): void {
    const pc = this.pc;
    this.channel = undefined;
    this.pc = undefined;
    this.subscriptions.clear();
    pc?.close();
  }
}
