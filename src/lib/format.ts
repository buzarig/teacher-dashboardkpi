import { uk } from '@/messages/uk';

// Dates, times and numbers use the uk-UA locale; times are shown in Europe/Kyiv (Requirement 17.4).

const TIME_ZONE = 'Europe/Kyiv';

const dateTimeFormat = new Intl.DateTimeFormat('uk-UA', {
  timeZone: TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});

const numberFormat = new Intl.NumberFormat('uk-UA');

const kyivDateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatDateTime(date: Date): string {
  return dateTimeFormat.format(date);
}

export function formatNumber(n: number): string {
  return numberFormat.format(n);
}

/** Ukrainian relative time, values rounded down (Req 5.2). Strings come from uk.relative. */
export function formatRelativeSince(now: Date, then: Date): string {
  const d = Math.max(0, now.getTime() - then.getTime());
  if (d < MINUTE) {
    return uk.relative.justNow;
  }
  if (d < HOUR) {
    return uk.relative.minutes(Math.floor(d / MINUTE));
  }
  if (d < DAY) {
    return uk.relative.hours(Math.floor(d / HOUR));
  }
  return uk.relative.days(Math.floor(d / DAY));
}

/** The Kyiv calendar date of `date` as `YYYY-MM-DD`. */
export function kyivDateStamp(date: Date): string {
  const parts = kyivDateParts.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
