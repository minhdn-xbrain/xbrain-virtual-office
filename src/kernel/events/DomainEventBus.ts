import type { DomainEventMap } from './DomainEventMap';

type Listener<T> = (event: T) => void;

export class DomainEventBus<Events extends object = DomainEventMap> {
  private readonly listeners: {
    [K in keyof Events]?: Set<Listener<Events[K]>>;
  } = {};

  subscribe<K extends keyof Events>(name: K, listener: Listener<Events[K]>): () => void {
    const listeners = (this.listeners[name] ??= new Set<Listener<Events[K]>>());
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  publish<K extends keyof Events>(name: K, event: Events[K]): void {
    for (const listener of this.listeners[name] ?? []) listener(event);
  }
}
