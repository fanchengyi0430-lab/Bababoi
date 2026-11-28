/**
 * The projects' rules and database calls.
 *
 * A project is something the two of you work towards, measured by a number you choose yourselves
 * ("gym sessions", "kg", "dollars saved"). It has a start and a goal, and a bar that fills as
 * you post updates. An update either adds to the number ("+2 sessions") or states the new total
 * ("now 74.5 kg"): the project says which. A project is finished when both of you have switched
 * your tick on for it, and it is removed only when both of you have asked.
 */

import { type PreparedPhoto, MEDIA_BUCKET } from '@/features/journal/journal';
import { readFileBytes } from '@/features/journal/read-file-bytes';
import { type Pair } from '@/features/todos/todos';
import { toDateKey, type DateKey } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';

export const PROJECT_NAME_MAX_LENGTH = 80;
export const PROJECT_DESCRIPTION_MAX_LENGTH = 2000;
export const METRIC_NAME_MAX_LENGTH = 40;
export const UNIT_MAX_LENGTH = 16;
export const UPDATE_NOTE_MAX_LENGTH = 2000;
/** What the number is called when you leave that box empty. */
export const DEFAULT_METRIC_NAME = 'Progress';

/** add: each update adds an amount ("+3"). set: each update states the new total ("now at 75"). */
export type UpdateMode = 'add' | 'set';

export type ProjectRow = {
  id: string;
  couple_id: string;
  name: string;
  description: string;
  /** What is being counted: "Gym sessions", "Weight", "Savings". */
  metric_name: string;
  /** "sessions", "kg", "$". May be empty. */
  unit: string;
  start_value: number;
  target_value: number;
  /** Where the number stands now. Worked out by the database from the updates. */
  current_value: number;
  update_mode: UpdateMode;
  /** 'completed' exactly when both ticks are on. */
  status: 'active' | 'completed' | 'archived';
  /** How far from start to goal, from 0 to 1. Worked out by the database. */
  progress: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  /** The "finished" tick that was switched on first, and when. */
  finish_asked_by: string | null;
  finish_asked_at: string | null;
  /** The second person's tick: with it, the project is finished. */
  finish_agreed_by: string | null;
  finish_agreed_at: string | null;
  /** Who first asked for the project to be removed, and when. */
  removal_asked_by: string | null;
  removal_asked_at: string | null;
};

export type ProjectUpdateRow = {
  id: string;
  couple_id: string;
  project_id: string;
  note: string;
  /** In an 'add' project: the amount added. In a 'set' project: the new total. Null when the update is only words or a photo. */
  value: number | null;
  /** Where the update's photo is in the storage bucket, if it has one. */
  photo_path: string | null;
  /** The order updates were posted in. */
  seq: number;
  created_by: string | null;
  created_at: string;
};

/** Sort orders for loading each table (see `useLiveRows`). */
export const PROJECT_ORDER = 'created_at.desc';
export const UPDATE_ORDER = 'seq.desc';

/** What the "new project" and "edit project" forms hand over. */
export type ProjectDraft = {
  name: string;
  description: string;
  metricName: string;
  unit: string;
  startValue: number;
  targetValue: number;
  updateMode: UpdateMode;
};

/** What the "add an update" form hands over. At least one of the three says something. */
export type UpdateDraft = {
  note: string;
  value: number | null;
  photo: PreparedPhoto | null;
};

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/**
 * How far a number is from start to goal, from 0 to 1. Works for goals that go down (80 kg to
 * 70 kg) as well as up. Mirrors the database's `progress` column.
 */
export function progressBetween(start: number, target: number, current: number): number {
  if (target === start) {
    return 0;
  }
  const fraction = (current - start) / (target - start);
  return Math.round(Math.min(1, Math.max(0, fraction)) * 10000) / 10000;
}

/**
 * Where a project's number stands, given its updates. Mirrors the database's
 * `recompute_project_value`, so the screen can show a new update before the database answers.
 */
export function valueFromUpdates(project: Pick<ProjectRow, 'update_mode' | 'start_value'>, updates: ProjectUpdateRow[]): number {
  const counted = updates.filter((update) => update.value !== null);
  if (project.update_mode === 'add') {
    return counted.reduce((total, update) => total + (update.value ?? 0), project.start_value);
  }
  const latest = counted.reduce<ProjectUpdateRow | null>((newest, update) => (!newest || update.seq > newest.seq ? update : newest), null);
  return latest?.value ?? project.start_value;
}

/** A project with its number and bar brought in step with its updates. */
export function withUpdatesCounted(project: ProjectRow, updates: ProjectUpdateRow[]): ProjectRow {
  const current = valueFromUpdates(project, updates);
  return { ...project, current_value: current, progress: progressBetween(project.start_value, project.target_value, current) };
}

/**
 * The total the project stood at after each update, by the update's id. An update with no
 * number leaves the total where it was.
 */
export function totalsAfterEach(project: Pick<ProjectRow, 'update_mode' | 'start_value'>, updates: ProjectUpdateRow[]): Record<string, number> {
  const totals: Record<string, number> = {};
  let total = project.start_value;
  for (const update of [...updates].sort((a, b) => a.seq - b.seq)) {
    if (update.value !== null) {
      total = project.update_mode === 'add' ? total + update.value : update.value;
    }
    totals[update.id] = total;
  }
  return totals;
}

/**
 * True for a project whose number is meant to come down (weight, a 5K time, a debt): its goal is
 * below its start. Nothing else is stored about the direction.
 */
export function goesDown(project: Pick<ProjectRow, 'start_value' | 'target_value'>): boolean {
  return project.target_value < project.start_value;
}

/** The bar's percentage as a whole number. It says 100 only once the goal is really reached. */
export function percentOf(progress: number): number {
  return progress >= 1 ? 100 : Math.min(99, Math.round(progress * 100));
}

export function isFinished(project: ProjectRow): boolean {
  return Boolean(project.finish_agreed_at);
}

/**
 * The day a finished project is filed under in the journal: the day its second tick went on, by
 * this phone's clock. Null while the project is still going.
 */
export function finishedDayOf(project: Pick<ProjectRow, 'finish_agreed_at'>): DateKey | null {
  return project.finish_agreed_at ? toDateKey(new Date(project.finish_agreed_at)) : null;
}

/** Whose "finished" ticks are on for a project. Both on means it is finished. */
export function finishTicksOf(project: ProjectRow, meId: string | null): Pair {
  if (!project.finish_asked_at) {
    return { mine: false, theirs: false };
  }
  if (project.finish_agreed_at) {
    return { mine: true, theirs: true };
  }
  const mine = project.finish_asked_by === meId;
  return { mine, theirs: !mine };
}

/**
 * What a project looks like after someone switches their own tick on or off. This mirrors the
 * database's `set_project_finished`. One person can never finish a project alone, and nobody
 * can switch off the other's tick.
 */
export function withFinishChange(project: ProjectRow, change: { by: string; on: boolean; at: string }): ProjectRow {
  const mineIsFirst = project.finish_asked_at !== null && project.finish_asked_by === change.by;
  const mineIsSecond = project.finish_agreed_at !== null && project.finish_agreed_by === change.by;

  if (!change.on) {
    if (mineIsSecond) {
      return { ...project, finish_agreed_by: null, finish_agreed_at: null, status: 'active' };
    }
    if (mineIsFirst) {
      // The other person's tick (if on) becomes the first.
      return {
        ...project,
        finish_asked_by: project.finish_agreed_by,
        finish_asked_at: project.finish_agreed_at,
        finish_agreed_by: null,
        finish_agreed_at: null,
        status: 'active',
      };
    }
    return project;
  }

  if (!project.finish_asked_at) {
    return { ...project, finish_asked_by: change.by, finish_asked_at: change.at };
  }
  if (mineIsFirst || mineIsSecond || project.finish_agreed_at) {
    return project;
  }
  return { ...project, finish_agreed_by: change.by, finish_agreed_at: change.at, status: 'completed' };
}

/** Who has asked for a project to be removed. It goes only when both have. */
export function projectRemovalAsksOf(project: ProjectRow, meId: string | null): Pair {
  if (!project.removal_asked_at) {
    return { mine: false, theirs: false };
  }
  const mine = project.removal_asked_by === meId;
  return { mine, theirs: !mine };
}

/**
 * What a project looks like after someone asks to remove it, or takes that back: the changed
 * project, or null when that was the second request and the project is now gone. Mirrors the
 * database's `set_project_removal`.
 */
export function withProjectRemovalChange(
  project: ProjectRow,
  change: { by: string; remove: boolean; at: string },
): ProjectRow | null {
  const mine = project.removal_asked_at !== null && project.removal_asked_by === change.by;

  if (!change.remove) {
    return mine ? { ...project, removal_asked_by: null, removal_asked_at: null } : project;
  }
  if (!project.removal_asked_at) {
    return { ...project, removal_asked_by: change.by, removal_asked_at: change.at };
  }
  return mine ? project : null;
}

/** Only the person who posted an update can remove it. */
export function canRemoveUpdate(update: ProjectUpdateRow, meId: string | null): boolean {
  return update.created_by !== null && update.created_by === meId;
}

// ---------------------------------------------------------------------------
// Numbers, as people type and read them
// ---------------------------------------------------------------------------

/** The largest number a box accepts. Far beyond any real goal; it only keeps nonsense out. */
const LARGEST_AMOUNT = 1_000_000_000;

/**
 * Reads a number someone typed: "12", "74.5", "74,5", "1,850", "-3". Returns null when it is
 * not a number. A comma followed by one or two digits at the end is read as a decimal comma;
 * other commas and spaces are taken as thousands separators.
 */
export function parseAmount(text: string): number | null {
  let tidy = text.trim().replace(/\s/g, '').replace(/−/g, '-');
  if (tidy === '') {
    return null;
  }
  if (!tidy.includes('.') && /,\d{1,2}$/.test(tidy)) {
    tidy = tidy.replace(/,(\d{1,2})$/, '.$1');
  }
  tidy = tidy.replace(/,/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tidy)) {
    return null;
  }
  const amount = Number(tidy);
  if (!Number.isFinite(amount) || Math.abs(amount) > LARGEST_AMOUNT) {
    return null;
  }
  // Two decimals are plenty, and keep sums free of stray digits.
  return Math.round(amount * 100) / 100;
}

/** A number as it is shown: "1,850", "74.5". At most two decimals. */
export function formatNumber(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/** A number as it is put into an edit box: plain digits, "1850", "74.5". */
export function editableNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Units that are written in front of the number. */
const LEADING_UNITS = new Set(['$', '€', '£', '¥', '₩', '₹', 'CHF', 'kr']);

/** A number with its unit: "23 sessions", "74.5 kg", "$1,850", "62%". */
export function formatAmount(value: number, unit: string): string {
  const number = formatNumber(Math.abs(value));
  const sign = value < 0 ? '−' : '';
  const tidy = unit.trim();
  if (tidy === '') {
    return `${sign}${number}`;
  }
  if (LEADING_UNITS.has(tidy)) {
    return `${sign}${tidy}${tidy.length > 1 ? ' ' : ''}${number}`;
  }
  return tidy === '%' ? `${sign}${number}%` : `${sign}${number} ${tidy}`;
}

/** An amount added or taken away: "+3 sessions", "−0.5 kg". */
export function formatChange(value: number, unit: string): string {
  return value < 0 ? formatAmount(value, unit) : `+${formatAmount(value, unit)}`;
}

/** How far is left to the goal, as a positive number (0 once it is reached or passed). */
export function amountLeft(project: Pick<ProjectRow, 'start_value' | 'target_value' | 'current_value'>): number {
  const goingUp = project.target_value > project.start_value;
  const left = goingUp ? project.target_value - project.current_value : project.current_value - project.target_value;
  return Math.max(0, Math.round(left * 100) / 100);
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

/** The table's columns, from what a form hands over. */
function columnsOf(draft: ProjectDraft) {
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    metric_name: draft.metricName.trim() || DEFAULT_METRIC_NAME,
    unit: draft.unit.trim(),
    start_value: draft.startValue,
    target_value: draft.targetValue,
    update_mode: draft.updateMode,
  };
}

/** Numbers can arrive from the database as text when they are very long: make sure they are numbers. */
export function tidyProject(row: ProjectRow): ProjectRow {
  return {
    ...row,
    start_value: Number(row.start_value),
    target_value: Number(row.target_value),
    current_value: Number(row.current_value),
    progress: Number(row.progress),
  };
}

export function tidyUpdate(row: ProjectUpdateRow): ProjectUpdateRow {
  return { ...row, value: row.value === null ? null : Number(row.value), seq: Number(row.seq) };
}

export async function insertProject(draft: ProjectDraft): Promise<ProjectRow> {
  const { data, error } = await requireSupabase().from('projects').insert(columnsOf(draft)).select().single();
  if (error) {
    throw error;
  }
  return tidyProject(data as ProjectRow);
}

/** Saves a project's name, description and goal. Either of you can. */
export async function updateProject(id: string, draft: ProjectDraft): Promise<ProjectRow> {
  const { data, error } = await requireSupabase().from('projects').update(columnsOf(draft)).eq('id', id).select().single();
  if (error) {
    throw error;
  }
  return tidyProject(data as ProjectRow);
}

/** Switches your own "finished" tick on or off. Returns the project as it now stands. */
export async function setProjectFinished(id: string, finished: boolean): Promise<ProjectRow> {
  const { data, error } = await requireSupabase().rpc('set_project_finished', { p_project_id: id, p_finished: finished });
  if (error) {
    throw error;
  }
  return tidyProject(data as ProjectRow);
}

/**
 * Asks for a project to be removed, or takes that back. Returns true when this was the second
 * request and the project is now gone for good; its updates' photo files are then removed too.
 */
export async function setProjectRemoval(id: string, remove: boolean): Promise<boolean> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('set_project_removal', { p_project_id: id, p_remove: remove });
  if (error) {
    throw error;
  }
  const result = data as { removed: boolean; paths: string[] } | null;
  if (!result?.removed) {
    return false;
  }
  // The project is gone either way. Files that could not be removed only take up space, so
  // that is not reported as a failure.
  if (result.paths.length > 0) {
    await supabase.storage.from(MEDIA_BUCKET).remove(result.paths);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------

/** A file name nothing else in the folder has. */
function freshFileName(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Posts an update to a project: its photo file first (if it has one), then its row. If the row
 * cannot be written, the file is taken away again so nothing is left behind.
 */
export async function insertProjectUpdate(spaceId: string, projectId: string, draft: UpdateDraft): Promise<ProjectUpdateRow> {
  const supabase = requireSupabase();
  let path: string | null = null;

  if (draft.photo) {
    path = `${spaceId}/projects/${projectId}/${freshFileName()}.jpg`;
    const bytes = await readFileBytes(draft.photo.uri);
    const upload = await supabase.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: 'image/jpeg' });
    if (upload.error) {
      throw upload.error;
    }
  }

  const { data, error } = await supabase
    .from('project_updates')
    .insert({ project_id: projectId, note: draft.note.trim(), value: draft.value, photo_path: path })
    .select()
    .single();
  if (error) {
    if (path) {
      await supabase.storage.from(MEDIA_BUCKET).remove([path]);
    }
    throw error;
  }
  return tidyUpdate(data as ProjectUpdateRow);
}

/** Removes an update for both of you: its row, then its photo file. The database only lets its author do this. */
export async function deleteProjectUpdate(update: ProjectUpdateRow): Promise<void> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.from('project_updates').delete().eq('id', update.id).select('id');
  if (error) {
    throw error;
  }
  if (!data || data.length === 0) {
    throw new Error('Only the person who posted this update can remove it.');
  }
  if (update.photo_path) {
    await supabase.storage.from(MEDIA_BUCKET).remove([update.photo_path]);
  }
}

// ---------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------

/** Where the number stands against the goal: "23 of 40 sessions", "$1,850 of $3,000", "32.5 min (goal 30 min)". */
export function standingOf(project: Pick<ProjectRow, 'start_value' | 'target_value' | 'current_value' | 'unit'>): string {
  const goingUp = project.target_value > project.start_value;
  if (!goingUp) {
    return `${formatAmount(project.current_value, project.unit)}  ·  goal ${formatAmount(project.target_value, project.unit)}`;
  }
  const unit = project.unit.trim();
  if (unit === '' || unit === '%' || LEADING_UNITS.has(unit)) {
    return `${formatAmount(project.current_value, unit)} of ${formatAmount(project.target_value, unit)}`;
  }
  return `${formatNumber(project.current_value)} of ${formatAmount(project.target_value, unit)}`;
}

/** What an update did to the number: "+2 sessions", "Now 74.5 kg", or null when it carries no number. */
export function updateHeadline(project: Pick<ProjectRow, 'update_mode' | 'unit'>, update: ProjectUpdateRow): string | null {
  if (update.value === null) {
    return null;
  }
  return project.update_mode === 'add' ? formatChange(update.value, project.unit) : `Now ${formatAmount(update.value, project.unit)}`;
}
