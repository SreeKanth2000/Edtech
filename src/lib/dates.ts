/**
 * Dates and times, shown in India time (IST) for everyone (see viewer-tz.ts). Everything is stored in UTC (the database
 * keeps milliseconds since 1970 UTC; the browser sends ISO UTC strings such as
 * "2026-12-28T09:34:00.000Z"). Pages are drawn on Cloudflare's servers, which run on UTC, so a time
 * is never formatted without a time zone: always pass the viewer's (useTimeZone / viewerTimeZone).
 */

/** Used when the viewer's time zone isn't known yet: India. */
export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

/** Old names some browsers still report, and the current name. */
const RENAMED: Record<string, string> = { "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu", "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Rangoon": "Asia/Yangon" };

/**
 * What a browser reports when its computer has no time zone set (a fresh install, a virtual
 * machine, some school PCs): not a real choice, so it's treated as unknown.
 */
const UNSET = /^(UTC|GMT|Etc\/.*|Universal|Zulu)$/i;

/** A real IANA time zone name (current spelling), or the default. */
export function safeTimeZone(tz: string | null | undefined): string {
  if (!tz || UNSET.test(tz)) return DEFAULT_TIME_ZONE;
  const name = RENAMED[tz] ?? tz;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: name });
    return name;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

type Input = Date | string | number | null | undefined;

function toDate(d: Input): Date | null {
  if (d == null || d === "") return null;
  const x = d instanceof Date ? d : new Date(d);
  return Number.isNaN(x.getTime()) ? null : x;
}

function parts(d: Date, tz: string, withTime: boolean, withYear = true) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTimeZone(tz),
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" as const } : {}),
    ...(withTime ? { hour: "numeric" as const, minute: "2-digit" as const, hour12: true } : {}),
  }).formatToParts(d);
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? "";
  return { day: get("day"), month: get("month"), year: get("year"), hour: get("hour"), minute: get("minute"), period: get("dayPeriod").toLowerCase() };
}

/**
 * The time zone's short name at that moment, so a time is never ambiguous: "IST", "GMT", "EST",
 * "GST", else an offset such as "GMT+8".
 */
export function zoneLabel(d: Input, tz: string = DEFAULT_TIME_ZONE): string {
  const x = toDate(d) ?? new Date();
  const name = (locale: string) =>
    new Intl.DateTimeFormat(locale, { timeZone: safeTimeZone(tz), timeZoneName: "short" }).formatToParts(x).find((p) => p.type === "timeZoneName")?.value ?? "";
  const inIndia = name("en-IN");
  if (!/^GMT[+-]/.test(inIndia)) return inIndia;
  const us = name("en-US");
  return /^GMT[+-]/.test(us) ? inIndia : us;
}

/**
 * "28 Dec 2026, 3:04 pm IST" in the given time zone: the one format for every date and time a
 * student, teacher or admin sees. Empty for no date.
 */
export function formatDateTime(d: Input, tz: string = DEFAULT_TIME_ZONE): string {
  const x = toDate(d);
  if (!x) return "";
  const p = parts(x, tz, true);
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${p.period} ${zoneLabel(x, tz)}`;
}

/** "28 Dec 2026" in the given time zone. */
export function formatDate(d: Input, tz: string = DEFAULT_TIME_ZONE): string {
  const x = toDate(d);
  if (!x) return "";
  const p = parts(x, tz, false);
  return `${p.day} ${p.month} ${p.year}`;
}

/** "3:04 pm IST" in the given time zone. */
export function formatTime(d: Input, tz: string = DEFAULT_TIME_ZONE): string {
  const x = toDate(d);
  if (!x) return "";
  const p = parts(x, tz, true, false);
  return `${p.hour}:${p.minute} ${p.period} ${zoneLabel(x, tz)}`;
}

/** How far the time zone is ahead of UTC at that moment, in milliseconds. */
function offsetMs(at: number, tz: string): number {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTimeZone(tz),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(at));
  const n = (type: string) => Number(p.find((x) => x.type === type)?.value ?? 0);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return asUtc - Math.floor(at / 1000) * 1000;
}

/** A UTC moment as a datetime-local input value ("2026-12-28T15:04") in the given time zone. */
export function toZonedInput(d: Input, tz: string = DEFAULT_TIME_ZONE): string {
  const x = toDate(d);
  if (!x) return "";
  const local = new Date(x.getTime() + offsetMs(x.getTime(), tz));
  return local.toISOString().slice(0, 16);
}

/**
 * A datetime-local value ("2026-12-28T15:04"), read as a wall-clock time in the given time zone,
 * to the UTC moment it means. Null for anything that isn't a date and time.
 */
export function fromZonedInput(value: string, tz: string = DEFAULT_TIME_ZONE): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Two passes settle times next to a daylight-saving change.
  let utc = wall - offsetMs(wall, tz);
  utc = wall - offsetMs(utc, tz);
  return new Date(utc);
}

/**
 * A date or time sent by a form or the browser, as a UTC moment. A value with its own zone
 * ("…Z" or "+05:30") is taken as it is; one without ("2026-12-28T15:04" or "2026-12-28") is read
 * in the given time zone, never as UTC. A plain date means the end of that day (e.g. "valid until").
 */
export function parseInstant(value: string | null | undefined, tz: string = DEFAULT_TIME_ZONE): Date | null {
  const v = String(value ?? "").trim();
  if (!v) return null;
  if (/T.*([zZ]|[+-]\d{2}:?\d{2})$/.test(v)) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return fromZonedInput(`${v}T23:59`, tz);
  return fromZonedInput(v, tz);
}
