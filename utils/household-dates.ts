export function dateInTimeZone(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export const householdTimeZones = [
  ["UTC", "Coordinated Universal Time (UTC)"],
  ["Pacific/Honolulu", "Hawaii Standard Time"],
  ["America/Anchorage", "Alaska Time"],
  ["America/Los_Angeles", "Pacific Time"],
  ["America/Phoenix", "Mountain Standard Time (No Daylight Saving)"],
  ["America/Denver", "Mountain Time"],
  ["America/Chicago", "Central Time"],
  ["America/New_York", "Eastern Time"],
  ["America/Halifax", "Atlantic Time"],
  ["America/St_Johns", "Newfoundland Time"],
  ["America/Sao_Paulo", "Brasília Time"],
  ["Europe/London", "Greenwich Mean Time / British Summer Time"],
  ["Europe/Paris", "Central European Time"],
  ["Europe/Athens", "Eastern European Time"],
  ["Africa/Johannesburg", "South Africa Standard Time"],
  ["Africa/Nairobi", "East Africa Time"],
  ["Asia/Dubai", "Gulf Standard Time"],
  ["Asia/Karachi", "Pakistan Standard Time"],
  ["Asia/Kolkata", "India Standard Time"],
  ["Asia/Dhaka", "Bangladesh Standard Time"],
  ["Asia/Bangkok", "Indochina Time"],
  ["Asia/Shanghai", "China Standard Time"],
  ["Asia/Tokyo", "Japan Standard Time"],
  ["Australia/Perth", "Australian Western Standard Time"],
  ["Australia/Adelaide", "Australian Central Time"],
  [
    "Australia/Brisbane",
    "Australian Eastern Standard Time (No Daylight Saving)",
  ],
  ["Australia/Sydney", "Australian Eastern Time"],
  ["Pacific/Auckland", "New Zealand Time"],
] as const;

export function householdTimeZoneLabel(timeZone: string) {
  const namedZone = householdTimeZones.find(([value]) => value === timeZone);
  if (namedZone) return namedZone[1];

  // Keep previously saved zones selectable even when they aren't in the list.
  const formatter = new Intl.DateTimeFormat("en", {
    timeZone,
    timeZoneName: "long",
  });
  return (
    formatter
      .formatToParts(new Date("2026-01-01T00:00:00Z"))
      .find(({ type }) => type === "timeZoneName")?.value ?? timeZone
  );
}
