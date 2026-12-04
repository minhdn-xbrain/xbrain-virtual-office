import { DEFAULT_OFFICE_TIME_ZONE } from '../kernel/types/dateKeys';

let timeZone = import.meta.env?.VITE_OFFICE_BUSINESS_TIME_ZONE ?? DEFAULT_OFFICE_TIME_ZONE;
let serverTimestamp: number | undefined;
let receivedAt = 0;

export function syncOfficeBusinessClock(timestamp?: number, zone?: string): void {
  if (zone) timeZone = zone;
  if (timestamp !== undefined && (serverTimestamp === undefined || timestamp >= serverTimestamp)) {
    serverTimestamp = timestamp;
    receivedAt = performance.now();
  }
}

export function officeBusinessTime() {
  return {
    timeZone,
    now: serverTimestamp === undefined ? Date.now() : serverTimestamp + Math.max(0, performance.now() - receivedAt),
  };
}
