export const DEFAULT_OFFICE_TIME_ZONE = 'Asia/Ho_Chi_Minh';
const formatters = new Map<string, Intl.DateTimeFormat>();

function dateFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      calendar: 'iso8601',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

export function getLocalDateKey(timestampMs = Date.now(), timeZone = DEFAULT_OFFICE_TIME_ZONE): string {
  const parts = Object.fromEntries(
    dateFormatter(timeZone)
      .formatToParts(timestampMs)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function getOfficeHour(timestampMs: number, timeZone = DEFAULT_OFFICE_TIME_ZONE): number {
  return Number(
    dateFormatter(timeZone)
      .formatToParts(timestampMs)
      .find(({ type }) => type === 'hour')?.value,
  );
}

export function getIsoWeekKey(timestampMs = Date.now(), timeZone = DEFAULT_OFFICE_TIME_ZONE): string {
  const utc = new Date(`${getLocalDateKey(timestampMs, timeZone)}T00:00:00Z`);
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}
