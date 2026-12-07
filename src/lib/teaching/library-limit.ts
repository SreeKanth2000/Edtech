import "server-only";

/** Questions each teacher may ask "Ask the library" per day (India time). Override with LIBRARY_DAILY_LIMIT. */
export function libraryDailyLimit() {
  const n = Number(process.env.LIBRARY_DAILY_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 20;
}
