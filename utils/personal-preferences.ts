export const choreFilters = {
  all: "All Open Assignments",
  overdue: "Overdue Assignments",
  upcoming: "Upcoming Assignments",
  completed: "Completed Assignments",
} as const;

export const dateFormats = {
  readable: "MMM D, YYYY",
  us: "MM/DD/YYYY",
  dayFirst: "DD/MM/YYYY",
  iso: "YYYY-MM-DD",
} as const;

export type ChoreFilter = keyof typeof choreFilters;
export type DateFormat = keyof typeof dateFormats;

export function parsePersonalPreferences(
  householdId: unknown,
  choreFilter: unknown,
  dateFormat: unknown,
) {
  return {
    householdId:
      typeof householdId === "string" &&
      /^[1-9]\d*$/.test(householdId) &&
      Number(householdId) <= 2_147_483_647
        ? householdId
        : "",
    choreFilter:
      typeof choreFilter === "string" &&
      Object.hasOwn(choreFilters, choreFilter)
        ? (choreFilter as ChoreFilter)
        : ("all" as const),
    dateFormat:
      typeof dateFormat === "string" && Object.hasOwn(dateFormats, dateFormat)
        ? (dateFormat as DateFormat)
        : ("us" as const),
  };
}

const readableDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function formatDueDate(date: string, format: DateFormat) {
  if (format === "iso") return date;
  const [year, month, day] = date.split("-");
  if (format === "us") return `${month}/${day}/${year}`;
  if (format === "dayFirst") return `${day}/${month}/${year}`;
  return readableDate.format(new Date(date));
}
