import { SFU_CHANNEL, SFU_DELIVERY } from '../../../shared/multiplayer/protocol/version';
import type { Env } from '../../env';

export interface SfuSession {
  id: string;
  stage: 'offer' | 'connected';
  control?: number;
  publisher?: number;
  subscriptions: Record<string, { epoch: string; channel: number }>;
}

interface Allocation {
  id?: number;
  errorCode?: string;
}
interface SfuResponse {
  sessionId?: string;
  sessionDescription?: { type: string; sdp: string };
  dataChannel?: Allocation;
  dataChannels?: Allocation[];
  errorCode?: string;
}

export class SfuSessionAdapter {
  readonly enabled: boolean;

  constructor(private readonly env: Env) {
    this.enabled =
      env.REALTIME_SFU_ENABLED === 'true' && Boolean(env.REALTIME_SFU_APP_ID && env.REALTIME_SFU_APP_SECRET);
  }

  async start(): Promise<{ session: SfuSession; offer: string }> {
    const { sessionId } = await this.request('POST', '/sessions/new');
    if (!sessionId) throw new Error('SFU session unavailable');
    const reply = await this.request('POST', this.path(sessionId, 'datachannels/establish'), {
      dataChannel: { location: 'remote', dataChannelName: 'server-events' },
    });
    if (
      reply.sessionDescription?.type !== 'offer' ||
      !reply.sessionDescription.sdp ||
      reply.dataChannel?.errorCode ||
      reply.dataChannel?.id === undefined ||
      !Number.isInteger(reply.dataChannel.id) ||
      reply.dataChannel.id < 0 ||
      reply.dataChannel.id > 65534
    )
      throw new Error('SFU offer unavailable');
    return {
      session: { id: sessionId, stage: 'offer', control: reply.dataChannel.id, subscriptions: {} },
      offer: reply.sessionDescription.sdp,
    };
  }

  async answer(session: SfuSession, sdp: string): Promise<void> {
    await this.request('PUT', this.path(session.id, 'renegotiate'), { sessionDescription: { type: 'answer', sdp } });
  }

  async allocate(session: SfuSession, publisher?: SfuSession): Promise<number> {
    const result = await this.request('POST', this.path(session.id, 'datachannels/new'), {
      dataChannels: [
        {
          dataChannelName: SFU_CHANNEL,
          ...SFU_DELIVERY,
          ...(publisher ? { location: 'remote', sessionId: publisher.id } : { location: 'local' }),
        },
      ],
    });
    const entry = result.dataChannels?.[0];
    if (
      entry?.errorCode ||
      entry?.id === undefined ||
      !Number.isInteger(entry.id) ||
      entry.id < 0 ||
      entry.id > 65534
    ) {
      throw new Error('SFU channel unavailable');
    }
    return entry.id;
  }

  async close(session: SfuSession, ids: number[]): Promise<void> {
    if (!ids.length) return;
    const body = { dataChannels: ids.map((id) => ({ id })) };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await this.request('PUT', this.path(session.id, 'datachannels/close'), body);
        if (result.dataChannels?.every((entry) => !entry.errorCode || entry.errorCode === 'close_track_error')) return;
      } catch {
        // A disconnected peer can already have been removed by the SFU.
      }
    }
  }

  private path(id: string, suffix: string): string {
    return `/sessions/${encodeURIComponent(id)}/${suffix}`;
  }

  private async request(method: string, path: string, body?: object): Promise<SfuResponse> {
    if (!this.enabled) throw new Error('SFU disabled');
    const result = await fetch(
      `https://rtc.live.cloudflare.com/v1/apps/${encodeURIComponent(this.env.REALTIME_SFU_APP_ID!)}${path}`,
      {
        method,
        signal: AbortSignal.timeout(6_000),
        headers: { Authorization: `Bearer ${this.env.REALTIME_SFU_APP_SECRET}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    if (!result.ok) throw new Error(`SFU request failed (${result.status})`);
    const data: SfuResponse = await result.json();
    if (data.errorCode) throw new Error('SFU rejected the action');
    return data;
  }
}
