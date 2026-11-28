/**
 * Calendar days, and how dates and times are written out in the app.
 *
 * A calendar day is passed around as a "date key": the text 'YYYY-MM-DD', which is also how the
 * database stores a date. It always means that day where the person is (never UTC), so nothing
 * here may hand such a text to `new Date(...)` directly: that would read it as UTC.
 */

/** A calendar day as 'YYYY-MM-DD'. */
export type DateKey = string;

/** The day a week starts on: 0 is Sunday, 1 is Monday. Change it here and every calendar follows. */
export const WEEK_STARTS_ON: 0 | 1 = 0;

const pad = (value: number) => String(value).padStart(2, '0');

export function toDateKey(date: Date): DateKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The start of that day, in the phone's own time zone. */
export function fromDateKey(key: DateKey): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function todayKey(): DateKey {
  return toDateKey(new Date());
}

export function addDays(key: DateKey, days: number): DateKey {
  const date = fromDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function addMonths(key: DateKey, months: number): DateKey {
  const date = fromDateKey(key);
  // Go via the 1st so that "31 January plus a month" lands in February, not March.
  return toDateKey(new Date(date.getFullYear(), date.getMonth() + months, 1));
}

export function startOfWeek(key: DateKey): DateKey {
  const date = fromDateKey(key);
  const daysIn = (date.getDay() - WEEK_STARTS_ON + 7) % 7;
  return addDays(key, -daysIn);
}

export function startOfMonth(key: DateKey): DateKey {
  return `${key.slice(0, 8)}01`;
}

export function endOfMonth(key: DateKey): DateKey {
  const date = fromDateKey(key);
  return toDateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

/** The day with that year, month (1 to 12) and day of the month. */
export function dateKeyOf(year: number, month: number, day: number): DateKey {
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

/** How many days a month (1 to 12) has in a given year. */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** How many days from one day to another: 1 from today to tomorrow, negative going back. */
export function daysBetween(from: DateKey, to: DateKey): number {
  // Rounded, because a day is 23 or 25 hours long when the clocks change.
  return Math.round((fromDateKey(to).getTime() - fromDateKey(from).getTime()) / 86_400_000);
}

/** The twelve month names in order: "Jan" … "Dec", or "January" … "December". */
export function monthNames(length: 'short' | 'long' = 'short'): string[] {
  return Array.from({ length: 12 }, (_, index) => new Date(2023, index, 1).toLocaleDateString(undefined, { month: length }));
}

/** A day of the year without a year: "March 14". */
export function formatMonthDay(month: number, day: number): string {
  // 2024 had a 29 February, so every day of the year can be written.
  return new Date(2024, month - 1, day).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}

/** The weeks to draw for a month: whole weeks, so the first and last may include neighbouring days. */
export function weeksOfMonth(monthKey: DateKey): DateKey[][] {
  const last = endOfMonth(monthKey);
  const weeks: DateKey[][] = [];
  let day = startOfWeek(startOfMonth(monthKey));
  while (day <= last) {
    const week: DateKey[] = [];
    for (let index = 0; index < 7; index += 1) {
      week.push(day);
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** One-letter weekday names in calendar order, e.g. S M T W T F S. */
export function weekdayLetters(): string[] {
  // 1 January 2023 was a Sunday.
  return Array.from({ length: 7 }, (_, index) =>
    new Date(2023, 0, 1 + WEEK_STARTS_ON + index).toLocaleDateString(undefined, { weekday: 'narrow' }),
  );
}

const thisYear = () => new Date().getFullYear();

/** "Fri, Nov 27" (the year is added when it is not this year). */
export function formatDay(key: DateKey, withWeekday = true): string {
  const date = fromDateKey(key);
  return date.toLocaleDateString(undefined, {
    weekday: withWeekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === thisYear() ? undefined : 'numeric',
  });
}

/** "Friday, November 27" (the year is added when it is not this year). */
export function formatLongDay(key: DateKey): string {
  const date = fromDateKey(key);
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() === thisYear() ? undefined : 'numeric',
  });
}

/** "Friday, Nov 27": a whole weekday with a short month, for a page title (the year is added when it is not this year). */
export function formatTitleDay(key: DateKey): string {
  const date = fromDateKey(key);
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === thisYear() ? undefined : 'numeric',
  });
}

/** "December" (or "December 2027" when it is not this year). */
export function formatMonth(key: DateKey, alwaysWithYear = false): string {
  const date = fromDateKey(key);
  return date.toLocaleDateString(undefined, {
    month: 'long',
    year: alwaysWithYear || date.getFullYear() !== thisYear() ? 'numeric' : undefined,
  });
}

/** A moment the database recorded, as "Nov 27, 3:14 PM" in the phone's own time zone. */
export function formatStamp(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === thisYear() ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** True for a real calendar day written as 'YYYY-MM-DD' (so not '2026-02-31', and not any other text). */
export function isDateKey(text: string): text is DateKey {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && toDateKey(fromDateKey(text)) === text;
}

/** "Today", "Yesterday", or null for any other day. */
export function relativeDayWord(key: DateKey): string | null {
  const today = todayKey();
  if (key === today) {
    return 'Today';
  }
  if (key === addDays(today, -1)) {
    return 'Yesterday';
  }
  return null;
}
