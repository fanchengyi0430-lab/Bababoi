/**
 * A few projects for preview mode (looking around with no backend): one that counts up, one
 * that states its total, one whose goal goes down, one waiting for your tick, one your partner
 * has asked to remove, and one finished together.
 */

import { sampleDrawing } from '@/features/journal/sample-journal';
import { withUpdatesCounted, type ProjectRow, type ProjectUpdateRow, type UpdateMode } from '@/features/projects/projects';
import { PREVIEW_ME, PREVIEW_PARTNER } from '@/lib/people';

export type SampleProjects = {
  projects: ProjectRow[];
  updates: ProjectUpdateRow[];
  /** What to show for each sample photo, by its storage path. */
  links: Record<string, string>;
};

let count = 0;
const nextId = (kind: string) => `sample-${kind}-${(count += 1)}`;

/** A moment `minutesAgo` minutes before the app was opened. */
const timeAgo = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

const HOUR = 60;
const DAY = 24 * HOUR;

type Goal = {
  metric: string;
  unit: string;
  start: number;
  target: number;
  mode: UpdateMode;
  description?: string;
  /** Whose "finished" ticks are on, in the order they were switched on. Two means it is finished. */
  ticks?: string[];
  /** How long ago the first tick went on, in minutes. */
  tickedAgo?: number;
  /** Who has asked for the project to be removed. */
  removalAskedBy?: string;
};

type Post = {
  by: string;
  minutesAgo: number;
  value?: number;
  note?: string;
  photo?: Parameters<typeof sampleDrawing>[0];
};

/** Builds the sample projects. Called once, when the preview starts. */
export function buildSampleProjects(): SampleProjects {
  const sample: SampleProjects = { projects: [], updates: [], links: {} };
  let seq = 0;

  function project(name: string, startedBy: string, minutesAgo: number, goal: Goal, posts: Post[]) {
    const at = timeAgo(minutesAgo);
    const ticks = goal.ticks ?? [];
    const tickedAgo = goal.tickedAgo ?? 3 * HOUR;
    const row: ProjectRow = {
      id: nextId('project'),
      couple_id: 'preview',
      name,
      description: goal.description ?? '',
      metric_name: goal.metric,
      unit: goal.unit,
      start_value: goal.start,
      target_value: goal.target,
      current_value: goal.start,
      update_mode: goal.mode,
      status: ticks.length > 1 ? 'completed' : 'active',
      progress: 0,
      created_by: startedBy,
      updated_by: startedBy,
      created_at: at,
      updated_at: at,
      finish_asked_by: ticks[0] ?? null,
      finish_asked_at: ticks[0] ? timeAgo(tickedAgo) : null,
      finish_agreed_by: ticks[1] ?? null,
      finish_agreed_at: ticks[1] ? timeAgo(tickedAgo - HOUR) : null,
      removal_asked_by: goal.removalAskedBy ?? null,
      removal_asked_at: goal.removalAskedBy ? timeAgo(5 * HOUR) : null,
    };

    const updates = posts.map((post): ProjectUpdateRow => {
      const id = nextId('update');
      let path: string | null = null;
      if (post.photo) {
        path = `preview/projects/${row.id}/${id}.svg`;
        sample.links[path] = sampleDrawing(post.photo);
      }
      return {
        id,
        couple_id: 'preview',
        project_id: row.id,
        note: post.note ?? '',
        value: post.value ?? null,
        photo_path: path,
        seq: (seq += 1),
        created_by: post.by,
        created_at: timeAgo(post.minutesAgo),
      };
    });

    sample.projects.push(withUpdatesCounted(row, updates));
    sample.updates.push(...updates);
  }

  project(
    'Gym together',
    PREVIEW_ME,
    40 * DAY,
    {
      metric: 'Gym sessions',
      unit: 'sessions',
      start: 0,
      target: 40,
      mode: 'add',
      description: 'Forty sessions before the summer trip. Going together counts once, not twice.',
    },
    [
      { by: PREVIEW_ME, minutesAgo: 39 * DAY, value: 4, note: 'First week done. Everything hurts.' },
      { by: PREVIEW_PARTNER, minutesAgo: 30 * DAY, value: 6 },
      { by: PREVIEW_ME, minutesAgo: 21 * DAY, value: 5, note: 'Leg day twice this week.', photo: 'morning' },
      { by: PREVIEW_PARTNER, minutesAgo: 12 * DAY, value: 5, note: 'New personal best on the rowing machine!' },
      { by: PREVIEW_ME, minutesAgo: 2 * DAY, value: 3 },
    ],
  );

  project(
    'Save for Japan',
    PREVIEW_PARTNER,
    60 * DAY,
    { metric: 'Savings', unit: '$', start: 0, target: 3000, mode: 'set', description: 'Flights first, then the rail pass.' },
    [
      { by: PREVIEW_PARTNER, minutesAgo: 55 * DAY, value: 600 },
      { by: PREVIEW_ME, minutesAgo: 30 * DAY, value: 1200, note: 'Tax refund went straight in.' },
      { by: PREVIEW_PARTNER, minutesAgo: 4 * DAY, value: 1850, note: 'Halfway and a bit. Found cheaper flights for April.', photo: 'sunset' },
    ],
  );

  // A goal that goes down: the bar fills as the time drops.
  project(
    '5K under 30 minutes',
    PREVIEW_ME,
    35 * DAY,
    { metric: '5K time', unit: 'min', start: 36, target: 30, mode: 'set' },
    [
      { by: PREVIEW_ME, minutesAgo: 28 * DAY, value: 35.2 },
      { by: PREVIEW_PARTNER, minutesAgo: 14 * DAY, value: 33.8, note: 'Ran the lake loop without stopping.', photo: 'lake' },
      { by: PREVIEW_ME, minutesAgo: 6 * DAY, value: 32.5 },
    ],
  );

  // The goal is reached and your partner has ticked it: it waits for your tick.
  project(
    'Read 12 books',
    PREVIEW_PARTNER,
    90 * DAY,
    { metric: 'Books', unit: 'books', start: 0, target: 12, mode: 'add', ticks: [PREVIEW_PARTNER] },
    [
      { by: PREVIEW_PARTNER, minutesAgo: 80 * DAY, value: 3 },
      { by: PREVIEW_ME, minutesAgo: 50 * DAY, value: 4, note: 'The long train rides helped.' },
      { by: PREVIEW_PARTNER, minutesAgo: 20 * DAY, value: 3 },
      { by: PREVIEW_ME, minutesAgo: 1 * DAY, value: 2, note: 'Twelve! Finished the last one on the sofa.' },
    ],
  );

  // Your partner has asked to remove this one: it waits for your answer.
  project(
    'Morning stretches',
    PREVIEW_PARTNER,
    10 * DAY,
    { metric: 'Mornings', unit: 'days', start: 0, target: 30, mode: 'add', removalAskedBy: PREVIEW_PARTNER },
    [{ by: PREVIEW_PARTNER, minutesAgo: 9 * DAY, value: 4, note: 'We keep forgetting. Maybe not this one.' }],
  );

  project(
    'Paint the hallway',
    PREVIEW_ME,
    45 * DAY,
    { metric: 'Walls done', unit: '%', start: 0, target: 100, mode: 'set', ticks: [PREVIEW_ME, PREVIEW_PARTNER], tickedAgo: 42 * DAY - HOUR },
    [
      { by: PREVIEW_ME, minutesAgo: 44 * DAY, value: 25, note: 'Taped and primed.' },
      { by: PREVIEW_PARTNER, minutesAgo: 43 * DAY, value: 70 },
      { by: PREVIEW_ME, minutesAgo: 42 * DAY, value: 100, note: 'Done. The pink was the right call.', photo: 'candy' },
    ],
  );

  return sample;
}
