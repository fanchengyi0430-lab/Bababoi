/**
 * The couple's special days, loaded once and shared by every screen that marks the calendar
 * with them (the Journal tab, a day's page, the Special days screen), and kept in step between
 * both phones. The US holidays are added here too, so screens ask one place what a day holds.
 *
 * In preview mode (no backend) it works on a few sample days held in memory.
 */

import { createContext, use, useState, type PropsWithChildren } from 'react';

import {
  deleteSpecialDay,
  insertSpecialDay,
  occasionsBetween,
  occasionsOn,
  SPECIAL_DAY_ORDER,
  updateSpecialDay,
  type Occasion,
  type SpecialDayDraft,
  type SpecialDayKind,
  type SpecialDayRow,
} from '@/features/special-days/special-days';
import { useLiveRows } from '@/lib/data/use-live-rows';
import { addDays, todayKey, type DateKey } from '@/lib/dates';
import { PREVIEW_ME, PREVIEW_PARTNER } from '@/lib/people';
import { useSession } from '@/lib/session';

export type SpecialDays = {
  loading: boolean;
  /** A plain sentence when the couple's special days could not be loaded, otherwise null. */
  error: string | null;
  /** The couple's own special days, in calendar order. */
  days: SpecialDayRow[];
  /** Everything a day is marked with: the couple's own special days first, then a holiday. */
  occasionsOn: (date: DateKey) => Occasion[];
  /** Everything from one day to another (both included), in calendar order. */
  occasionsBetween: (first: DateKey, last: DateKey) => Occasion[];

  /** Each of these throws if the change could not be saved. Either of you can make them. */
  add: (draft: SpecialDayDraft) => Promise<void>;
  edit: (day: SpecialDayRow, draft: SpecialDayDraft) => Promise<void>;
  remove: (day: SpecialDayRow) => Promise<void>;
};

const SpecialDaysContext = createContext<SpecialDays | null>(null);

export function useSpecialDays(): SpecialDays {
  const value = use(SpecialDaysContext);
  if (!value) {
    throw new Error('useSpecialDays must be used inside <SpecialDaysProvider>');
  }
  return value;
}

/** In calendar order, the way the database returns them. */
function inCalendarOrder(rows: SpecialDayRow[]): SpecialDayRow[] {
  return [...rows].sort((a, b) => a.month - b.month || a.day - b.day || a.created_at.localeCompare(b.created_at));
}

let made = 0;

/** A few days to look at in preview mode, placed around today so the calendar shows them. */
function buildSampleDays(): SpecialDayRow[] {
  const today = todayKey();
  const thisYear = Number(today.slice(0, 4));
  const at = new Date().toISOString();

  const sample = (name: string, kind: SpecialDayKind, on: DateKey, sinceYear: number | null, by: string): SpecialDayRow => ({
    id: `sample-special-${(made += 1)}`,
    couple_id: 'preview',
    name,
    kind,
    month: Number(on.slice(5, 7)),
    day: Number(on.slice(8)),
    since_year: sinceYear,
    created_by: by,
    updated_by: by,
    created_at: at,
    updated_at: at,
  });

  return inCalendarOrder([
    sample('The day we met', 'anniversary', addDays(today, 4), thisYear - 3, PREVIEW_ME),
    sample('Robin’s birthday', 'birthday', addDays(today, -9), 1998, PREVIEW_PARTNER),
    sample('Mochi came home', 'other', addDays(today, 37), null, PREVIEW_PARTNER),
  ]);
}

export function SpecialDaysProvider({ children }: PropsWithChildren) {
  const { status, space } = useSession();
  const preview = status === 'preview';
  const spaceId = status === 'ready' && space ? space.id : null;

  const live = useLiveRows<SpecialDayRow>('special_days', spaceId, SPECIAL_DAY_ORDER);
  const [sample, setSample] = useState<SpecialDayRow[]>(buildSampleDays);

  const days = preview ? sample : live.rows;

  const shared = {
    days,
    occasionsOn: (date: DateKey) => occasionsOn(days, date),
    occasionsBetween: (first: DateKey, last: DateKey) => occasionsBetween(days, first, last),
  };

  let value: SpecialDays;

  if (preview) {
    value = {
      ...shared,
      loading: false,
      error: null,
      add: async (draft) => {
        const at = new Date().toISOString();
        const added: SpecialDayRow = {
          id: `sample-special-${(made += 1)}`,
          couple_id: 'preview',
          name: draft.name.trim(),
          kind: draft.kind,
          month: draft.month,
          day: draft.day,
          since_year: draft.sinceYear,
          created_by: PREVIEW_ME,
          updated_by: PREVIEW_ME,
          created_at: at,
          updated_at: at,
        };
        setSample((current) => inCalendarOrder([...current, added]));
      },
      edit: async (day, draft) => {
        setSample((current) =>
          inCalendarOrder(
            current.map((row) =>
              row.id === day.id
                ? {
                    ...row,
                    name: draft.name.trim(),
                    kind: draft.kind,
                    month: draft.month,
                    day: draft.day,
                    since_year: draft.sinceYear,
                    updated_by: PREVIEW_ME,
                    updated_at: new Date().toISOString(),
                  }
                : row,
            ),
          ),
        );
      },
      remove: async (day) => {
        setSample((current) => current.filter((row) => row.id !== day.id));
      },
    };
  } else {
    value = {
      ...shared,
      loading: live.loading,
      error: live.error,
      add: async (draft) => {
        const added = await insertSpecialDay(draft);
        live.setRows((rows) => inCalendarOrder([...rows.filter((row) => row.id !== added.id), added]));
        live.refresh();
      },
      edit: async (day, draft) => {
        try {
          const saved = await updateSpecialDay(day.id, draft);
          live.setRows((rows) => inCalendarOrder(rows.map((row) => (row.id === saved.id ? saved : row))));
        } finally {
          live.refresh();
        }
      },
      // Gone from the screen at once; the reload afterwards puts it back if the database said no.
      remove: async (day) => {
        live.setRows((rows) => rows.filter((row) => row.id !== day.id));
        try {
          await deleteSpecialDay(day.id);
        } finally {
          live.refresh();
        }
      },
    };
  }

  return <SpecialDaysContext value={value}>{children}</SpecialDaysContext>;
}
