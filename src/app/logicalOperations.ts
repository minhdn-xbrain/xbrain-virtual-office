/** Shares the whole operation, including its terminal effects, across concurrent callers. */
export class LogicalOperations {
  private readonly pending = new Map<string, Promise<unknown>>();
  private readonly notified = new Set<string>();

  run<T>(key: string, execute: () => Promise<T>): Promise<T> {
    const previous = this.pending.get(key);
    if (previous) return previous as Promise<T>;
    const task = Promise.resolve()
      .then(execute)
      .finally(() => {
        if (this.pending.get(key) === task) this.pending.delete(key);
      });
    this.pending.set(key, task);
    return task;
  }

  terminal(key: string, notify: () => void): void {
    if (this.notified.has(key)) return;
    this.notified.add(key);
    if (this.notified.size > 512) this.notified.delete(this.notified.values().next().value!);
    notify();
  }

  clear(): void {
    this.pending.clear();
    this.notified.clear();
  }
}
