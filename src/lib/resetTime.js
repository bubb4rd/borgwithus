function formatReset(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
    ...(timeZone ? { timeZone } : {}),
  }).formatToParts(date);

  const get = (type) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = get("hour");
  const minute = get("minute");
  const dayPeriod = get("dayPeriod");
  const tz = get("timeZoneName");
  const clock = minute && minute !== "00" ? `${hour}:${minute}` : hour;
  return [clock, dayPeriod, tz].filter(Boolean).join(" ");
}

// Formats the next daily quota reset (00:00 UTC) in the visitor's local time zone,
// e.g. "7 PM EST" (winter) or "8 PM EDT" (summer) in Eastern Time.
export function dailyResetTime(now = new Date(), timeZone) {
  const nextUtcMidnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  );
  try {
    const formatted = formatReset(nextUtcMidnight, timeZone);
    if (formatted) return formatted;
  } catch {
    // Fall back to Eastern Time if a time zone is unavailable or invalid.
  }
  return formatReset(nextUtcMidnight, "America/New_York");
}
