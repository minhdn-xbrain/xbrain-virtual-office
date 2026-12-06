export class NetworkDiagnostics {
  private startedAt = Date.now();
  private bytes = 0;
  private messages = 0;
  private snapshotAt = 0;
  private rtt?: number;
  private jitter = 0;
  private receivedVisual = 0;
  private missedVisual = 0;
  private visualSequenceGaps = 0;
  positionError = 0;

  message(bytes: number): void {
    this.bytes += bytes;
    this.messages++;
  }
  snapshot(): void {
    this.snapshotAt = Date.now();
  }

  ping(at: number): void {
    const rtt = Date.now() - at;
    if (this.rtt !== undefined) this.jitter += (Math.abs(rtt - this.rtt) - this.jitter) * 0.2;
    this.rtt = rtt;
  }

  visual(missing: number): void {
    this.receivedVisual++;
    this.visualSequenceGaps += missing;
  }
  missed(): void {
    this.missedVisual++;
  }

  inspect(transport: 'in-process' | 'websocket' | 'sfu' | 'offline', sfuState: string) {
    const now = Date.now();
    const seconds = Math.max(1, (now - this.startedAt) / 1000);
    return {
      transport,
      sfuState,
      rttMs: this.rtt ?? null,
      jitterMs: this.rtt === undefined ? null : this.jitter,
      visualGapRatio: this.receivedVisual
        ? this.visualSequenceGaps / (this.receivedVisual + this.visualSequenceGaps)
        : null,
      visualCheckpointFallbacks: this.missedVisual,
      visualPackets: this.receivedVisual,
      snapshotAgeMs: this.snapshotAt ? now - this.snapshotAt : null,
      positionError: this.positionError,
      messagesPerSecond: this.messages / seconds,
      estimatedBytesPerSecond: this.bytes / seconds,
    };
  }
}
