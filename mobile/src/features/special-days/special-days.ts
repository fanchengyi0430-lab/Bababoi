/**
 * Special days on the calendar: the couple's own (birthdays, anniversaries, anything else that
 * comes round every year) and the US holidays. The couple's own are stored in the database;
 * the holidays are worked out here from the calendar and stored nowhere.
 */

import { dateKeyOf, daysBetween, daysInMonth, formatMonthDay, type DateKey } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';

export type SpecialDayKind = 'birthday' | 'anniversary' | 'other';

/** One of the couple's own special days, as the database holds it. It comes round every year. */
export type SpecialDayRow = {
  id: string;
  couple_id: string;
  name: string;
  kind: SpecialDayKind;
  /** 1 to 12. */
  month: number;
  /** 1 to 31. */
  day: number;
  /** The year it began (a birth year, the year you got together), if the couple said. */
  since_year: number | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** What the form for a special day collects. */
export type SpecialDayDraft = {
  name: string;
  kind: SpecialDayKind;
  month: number;
  day: number;
  sinceYear: number | null;
};

/** Something a calendar day is marked with: one of the couple's own special days, or a holiday. */
export type Occasion = {
  /** Different for every occasion of a day. */
  key: string;
  date: DateKey;
  name: string;
  kind: SpecialDayKind | 'holiday';
  /** "turns 28", "3 years", or null when there is nothing to add. */
  detail: string | null;
  /** The couple's own special day behind it; null for a holiday. */
  row: SpecialDayRow | null;
};

export const SPECIAL_DAY_NAME_MAX_LENGTH = 60;
export const SINCE_YEAR_MIN = 1900;
export const SINCE_YEAR_MAX = 2200;
/** How the couple's special days are loaded: in calendar order. */
export const SPECIAL_DAY_ORDER = 'month.asc,day.asc,created_at.asc';

export const KIND_LABELS: Record<SpecialDayKind, string> = {
  birthday: 'Birthday',
  anniversary: 'Anniversary',
  other: 'Something else',
};

// ---------------------------------------------------------------------------
// US holidays
// ---------------------------------------------------------------------------

/** The day of the month of the n-th given weekday (0 is Sunday): the 4th Thursday, say. */
function nthWeekday(year: number, month: number, weekday: number, n: number): number {
  const first = new Date(year, month - 1, 1).getDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

/** The day of the month of the last given weekday (0 is Sunday). */
function lastWeekday(year: number, month: number, weekday: number): number {
  const last = daysInMonth(year, month);
  const lastIs = new Date(year, month - 1, last).getDay();
  return last - ((lastIs - weekday + 7) % 7);
}

const MONDAY = 1;
const THURSDAY = 4;

/**
 * The US national holidays the calendar shows, on the day itself rather than the day off work.
 * (Presidents' Day, Columbus Day and Veterans Day are national holidays too, and are left out on purpose.)
 */
const US_HOLIDAYS: { name: string; month: number; day: (year: number) => number }[] = [
  { name: 'New Year’s Day', month: 1, day: () => 1 },
  { name: 'Martin Luther King Jr. Day', month: 1, day: (year) => nthWeekday(year, 1, MONDAY, 3) },
  { name: 'Memorial Day', month: 5, day: (year) => lastWeekday(year, 5, MONDAY) },
  { name: 'Juneteenth', month: 6, day: () => 19 },
  { name: 'Independence Day', month: 7, day: () => 4 },
  { name: 'Labor Day', month: 9, day: (year) => nthWeekday(year, 9, MONDAY, 1) },
  { name: 'Thanksgiving', month: 11, day: (year) => nthWeekday(year, 11, THURSDAY, 4) },
  { name: 'Christmas Day', month: 12, day: () => 25 },
];

/** The US holidays of one year, in calendar order. */
export function usHolidaysOf(year: number): Occasion[] {
  return US_HOLIDAYS.map((holiday) => ({
    key: `holiday-${holiday.name}`,
    date: dateKeyOf(year, holiday.month, holiday.day(year)),
    name: holiday.name,
    kind: 'holiday',
    detail: null,
    row: null,
  }));
}

// ---------------------------------------------------------------------------
// When a special day falls
// ---------------------------------------------------------------------------

const yearOf = (date: DateKey) => Number(date.slice(0, 4));

/** The day one of the couple's special days falls on in a given year, or null before the year it began. */
export function occurrenceIn(row: Pick<SpecialDayRow, 'month' | 'day' | 'since_year'>, year: number): DateKey | null {
  if (row.since_year !== null && year < row.since_year) {
    return null;
  }
  // 29 February is kept on the 28th in a year without one.
  return dateKeyOf(year, row.month, Math.min(row.day, daysInMonth(year, row.month)));
}

/** What a given year adds to a special day: "turns 28" for a birthday, "3 years" otherwise. */
export function detailIn(row: Pick<SpecialDayRow, 'kind' | 'since_year'>, year: number): string | null {
  if (row.since_year === null || year <= row.since_year) {
    return null;
  }
  const years = year - row.since_year;
  if (row.kind === 'birthday') {
    return `turns ${years}`;
  }
  return years === 1 ? '1 year' : `${years} years`;
}

/** The first time a special day comes round on or after a given day. */
export function nextOccurrence(row: Pick<SpecialDayRow, 'month' | 'day' | 'since_year'>, from: DateKey): DateKey {
  const start = Math.max(yearOf(from), row.since_year ?? 0);
  const first = dateKeyOf(start, row.month, Math.min(row.day, daysInMonth(start, row.month)));
  return first >= from ? first : dateKeyOf(start + 1, row.month, Math.min(row.day, daysInMonth(start + 1, row.month)));
}

function occasionOf(row: SpecialDayRow, date: DateKey): Occasion {
  return { key: row.id, date, name: row.name, kind: row.kind, detail: detailIn(row, yearOf(date)), row };
}

/** Everything a day is marked with: the couple's own special days first, then a holiday. */
export function occasionsOn(rows: SpecialDayRow[], date: DateKey): Occasion[] {
  const year = yearOf(date);
  const own = rows.filter((row) => occurrenceIn(row, year) === date).map((row) => occasionOf(row, date));
  return [...own, ...usHolidaysOf(year).filter((holiday) => holiday.date === date)];
}

/** Everything in the days from `first` to `last` (both included), in calendar order. */
export function occasionsBetween(rows: SpecialDayRow[], first: DateKey, last: DateKey): Occasion[] {
  const found: Occasion[] = [];
  for (let year = yearOf(first); year <= yearOf(last); year += 1) {
    for (const row of rows) {
      const date = occurrenceIn(row, year);
      if (date && date >= first && date <= last) {
        found.push(occasionOf(row, date));
      }
    }
    found.push(...usHolidaysOf(year).filter((holiday) => holiday.date >= first && holiday.date <= last));
  }
  // Sorting keeps the order above within a day: the couple's own before a holiday.
  return found.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------

/** "Every March 14", with "since 2021" added when the couple said the year. */
export function repeatLabel(row: Pick<SpecialDayRow, 'month' | 'day' | 'since_year'>): string {
  const every = `Every ${formatMonthDay(row.month, row.day)}`;
  return row.since_year === null ? every : `${every}  ·  since ${row.since_year}`;
}

/** How far off a day is, counted from another: "today", "tomorrow", "in 12 days". */
export function awayLabel(date: DateKey, from: DateKey): string {
  const days = daysBetween(from, date);
  if (days === 0) {
    return 'today';
  }
  if (days === 1) {
    return 'tomorrow';
  }
  return `in ${days} days`;
}

// ---------------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------------

/** How many days a month can have at most, so 29 February can be chosen. */
export function mostDaysIn(month: number): number {
  return daysInMonth(2024, month);
}

/** Reads a whole number someone typed ("14", " 2021 "), or null when it is not one. */
export function parseWholeNumber(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{1,4}$/.test(trimmed) ? Number(trimmed) : null;
}

/** What is wrong with a draft, field by field; an empty object when it can be saved. */
export function draftProblems(draft: { name: string; month: number; day: string; sinceYear: string }): {
  name?: string;
  day?: string;
  sinceYear?: string;
} {
  const problems: { name?: string; day?: string; sinceYear?: string } = {};

  if (draft.name.trim() === '') {
    problems.name = 'Give the day a name.';
  }

  const day = parseWholeNumber(draft.day);
  if (day === null || day < 1) {
    problems.day = 'Which day of the month?';
  } else if (day > mostDaysIn(draft.month)) {
    problems.day = `That month has ${mostDaysIn(draft.month)} days.`;
  }

  if (draft.sinceYear.trim() !== '') {
    const year = parseWholeNumber(draft.sinceYear);
    if (year === null || year < SINCE_YEAR_MIN || year > SINCE_YEAR_MAX) {
      problems.sinceYear = 'A year like 2021, or leave it empty.';
    }
  }

  return problems;
}

// ---------------------------------------------------------------------------
// The database
// ---------------------------------------------------------------------------

const columnsOf = (draft: SpecialDayDraft) => ({
  name: draft.name.trim(),
  kind: draft.kind,
  month: draft.month,
  day: draft.day,
  since_year: draft.sinceYear,
});

/** Adds a special day to the couple's calendar. */
export async function insertSpecialDay(draft: SpecialDayDraft): Promise<SpecialDayRow> {
  const { data, error } = await requireSupabase().from('special_days').insert(columnsOf(draft)).select().single();
  if (error) {
    throw error;
  }
  return data as SpecialDayRow;
}

/** Saves a change to a special day. Either of you can. */
export async function updateSpecialDay(id: string, draft: SpecialDayDraft): Promise<SpecialDayRow> {
  const { data, error } = await requireSupabase().from('special_days').update(columnsOf(draft)).eq('id', id).select().single();
  if (error) {
    throw error;
  }
  return data as SpecialDayRow;
}

/** Removes a special day for both of you. Either of you can. */
export async function deleteSpecialDay(id: string): Promise<void> {
  const { error } = await requireSupabase().from('special_days').delete().eq('id', id);
  if (error) {
    throw error;
  }
}
