/**
 * The couple's projects and their updates, loaded once and shared by every screen that shows
 * them (the Projects tab, a project's page, Home), and kept in step between both phones.
 *
 * In preview mode (no backend) it works on a few sample projects held in memory, so the screens
 * can be tried without an account; nothing there is saved.
 */

import { createContext, use, useState, type PropsWithChildren } from 'react';

import { usePhotoLinks } from '@/features/journal/use-photo-links';
import {
  deleteProjectUpdate,
  insertProject,
  insertProjectUpdate,
  isFinished,
  PROJECT_ORDER,
  setProjectFinished,
  setProjectRemoval,
  tidyProject,
  tidyUpdate,
  totalsAfterEach,
  UPDATE_ORDER,
  updateProject,
  withFinishChange,
  withProjectRemovalChange,
  withUpdatesCounted,
  DEFAULT_METRIC_NAME,
  type ProjectDraft,
  type ProjectRow,
  type ProjectUpdateRow,
  type UpdateDraft,
} from '@/features/projects/projects';
import { buildSampleProjects, type SampleProjects } from '@/features/projects/sample-projects';
import { useLiveRows } from '@/lib/data/use-live-rows';
import { usePeople, type People } from '@/lib/people';
import { useSession } from '@/lib/session';

/** One project with everything in it. */
export type Project = {
  row: ProjectRow;
  /** Newest first. */
  updates: ProjectUpdateRow[];
  /** The total the project stood at after each update, by the update's id. */
  totals: Record<string, number>;
  /** When something last happened in it: its newest update, or when it was started. */
  touchedAt: string;
};

export type Projects = People & {
  loading: boolean;
  /** A plain sentence when the projects could not be loaded, otherwise null. */
  error: string | null;

  /** Projects under way, the one touched most recently first. */
  active: Project[];
  /** Projects you have both ticked as finished, the one finished most recently first. */
  finished: Project[];
  projectOf: (id: string) => Project | null;
  /** Where an update's photo loads from, or null while that is still being found out. */
  photoLink: (path: string) => string | null;

  /** Each of these throws if the change could not be saved. */

  /** Starts a project and returns it. */
  add: (draft: ProjectDraft) => Promise<ProjectRow>;
  /** Saves a project's name, description and goal. Either of you can. */
  edit: (project: ProjectRow, draft: ProjectDraft) => Promise<void>;
  postUpdate: (project: ProjectRow, draft: UpdateDraft) => Promise<void>;
  /** Only the person who posted an update can remove it. */
  removeUpdate: (update: ProjectUpdateRow) => Promise<void>;
  /** Switches your own "finished" tick on or off. The project is finished once both ticks are on. */
  setFinished: (project: ProjectRow, finished: boolean) => Promise<void>;
  /** Asks for a project to be removed, or takes that back. It goes for good once both have asked. */
  setRemoval: (project: ProjectRow, remove: boolean) => Promise<void>;
};

const ProjectsContext = createContext<Projects | null>(null);

export function useProjects(): Projects {
  const value = use(ProjectsContext);
  if (!value) {
    throw new Error('useProjects must be used inside <ProjectsProvider>');
  }
  return value;
}

let made = 0;
/** An id for something made in preview mode. */
const freshId = (kind: string) => `sample-${kind}-${Date.now()}-${(made += 1)}`;

/** Puts a project into a list: in place of the copy that is there, or added in front if it is new. */
function withProject(rows: ProjectRow[], project: ProjectRow): ProjectRow[] {
  return rows.some((row) => row.id === project.id) ? rows.map((row) => (row.id === project.id ? project : row)) : [project, ...rows];
}

export function ProjectsProvider({ children }: PropsWithChildren) {
  const { status, space } = useSession();
  const people = usePeople();
  const preview = status === 'preview';
  const spaceId = status === 'ready' && space ? space.id : null;
  const meId = people.meId ?? '';

  const liveProjects = useLiveRows<ProjectRow>('projects', spaceId, PROJECT_ORDER);
  const liveUpdates = useLiveRows<ProjectUpdateRow>('project_updates', spaceId, UPDATE_ORDER);
  const [sample, setSample] = useState<SampleProjects>(buildSampleProjects);

  const projectRows = preview ? sample.projects : liveProjects.rows.map(tidyProject);
  const updateRows = preview ? sample.updates : liveUpdates.rows.map(tidyUpdate);

  const photoPaths = updateRows.flatMap((update) => (update.photo_path ? [update.photo_path] : []));
  const liveLink = usePhotoLinks(preview ? [] : photoPaths, spaceId !== null);

  const updatesByProject = new Map<string, ProjectUpdateRow[]>();
  for (const update of updateRows) {
    const group = updatesByProject.get(update.project_id);
    if (group) {
      group.push(update);
    } else {
      updatesByProject.set(update.project_id, [update]);
    }
  }

  const projects: Project[] = projectRows.map((row) => {
    const updates = [...(updatesByProject.get(row.id) ?? [])].sort((a, b) => b.seq - a.seq);
    return {
      row,
      updates,
      totals: totalsAfterEach(row, updates),
      touchedAt: updates[0]?.created_at ?? row.created_at,
    };
  });

  const shared = {
    ...people,
    active: projects.filter((project) => !isFinished(project.row)).sort((a, b) => b.touchedAt.localeCompare(a.touchedAt)),
    finished: projects
      .filter((project) => isFinished(project.row))
      .sort((a, b) => (b.row.finish_agreed_at ?? '').localeCompare(a.row.finish_agreed_at ?? '')),
    projectOf: (id: string) => projects.find((project) => project.row.id === id) ?? null,
    photoLink: (path: string) => (preview ? (sample.links[path] ?? null) : liveLink(path)),
  };

  let value: Projects;

  if (preview) {
    const now = () => new Date().toISOString();

    const changeProject = (id: string, change: (project: ProjectRow) => ProjectRow) =>
      setSample((current) => ({ ...current, projects: current.projects.map((row) => (row.id === id ? change(row) : row)) }));

    /** Changes the sample updates, then brings one project's number in step with them. */
    const changeUpdates = (projectId: string, change: (updates: ProjectUpdateRow[]) => ProjectUpdateRow[]) =>
      setSample((current) => {
        const updates = change(current.updates);
        const ofProject = updates.filter((update) => update.project_id === projectId);
        return {
          ...current,
          updates,
          projects: current.projects.map((row) => (row.id === projectId ? withUpdatesCounted(row, ofProject) : row)),
        };
      });

    value = {
      ...shared,
      loading: false,
      error: null,
      add: async (draft) => {
        const at = now();
        const row: ProjectRow = {
          id: freshId('project'),
          couple_id: 'preview',
          name: draft.name.trim(),
          description: draft.description.trim(),
          metric_name: draft.metricName.trim() || DEFAULT_METRIC_NAME,
          unit: draft.unit.trim(),
          start_value: draft.startValue,
          target_value: draft.targetValue,
          current_value: draft.startValue,
          update_mode: draft.updateMode,
          status: 'active',
          progress: 0,
          created_by: meId,
          updated_by: meId,
          created_at: at,
          updated_at: at,
          finish_asked_by: null,
          finish_asked_at: null,
          finish_agreed_by: null,
          finish_agreed_at: null,
          removal_asked_by: null,
          removal_asked_at: null,
        };
        setSample((current) => ({ ...current, projects: [row, ...current.projects] }));
        return row;
      },
      edit: async (project, draft) => {
        const ofProject = updatesByProject.get(project.id) ?? [];
        changeProject(project.id, (row) =>
          withUpdatesCounted(
            {
              ...row,
              name: draft.name.trim(),
              description: draft.description.trim(),
              metric_name: draft.metricName.trim() || DEFAULT_METRIC_NAME,
              unit: draft.unit.trim(),
              start_value: draft.startValue,
              target_value: draft.targetValue,
              update_mode: draft.updateMode,
              updated_by: meId,
              updated_at: now(),
            },
            ofProject,
          ),
        );
      },
      postUpdate: async (project, draft) => {
        const id = freshId('update');
        const path = draft.photo ? `preview/projects/${project.id}/${id}.jpg` : null;
        const added: ProjectUpdateRow = {
          id,
          couple_id: 'preview',
          project_id: project.id,
          note: draft.note.trim(),
          value: draft.value,
          photo_path: path,
          seq: updateRows.reduce((highest, update) => Math.max(highest, update.seq), 0) + 1,
          created_by: meId,
          created_at: now(),
        };
        if (path && draft.photo) {
          const uri = draft.photo.uri;
          setSample((current) => ({ ...current, links: { ...current.links, [path]: uri } }));
        }
        changeUpdates(project.id, (updates) => [added, ...updates]);
      },
      removeUpdate: async (update) => {
        changeUpdates(update.project_id, (updates) => updates.filter((row) => row.id !== update.id));
      },
      setFinished: async (project, finished) => {
        changeProject(project.id, (row) => withFinishChange(row, { by: meId, on: finished, at: now() }));
      },
      setRemoval: async (project, remove) => {
        const changed = withProjectRemovalChange(project, { by: meId, remove, at: now() });
        if (changed) {
          changeProject(project.id, () => changed);
          return;
        }
        setSample((current) => ({
          ...current,
          projects: current.projects.filter((row) => row.id !== project.id),
          updates: current.updates.filter((row) => row.project_id !== project.id),
        }));
      },
    };
  } else {
    /** Changes one project on screen straight away, ahead of the database. */
    const changeProject = (id: string, change: (project: ProjectRow) => ProjectRow) =>
      liveProjects.setRows((rows) => rows.map((row) => (row.id === id ? change(tidyProject(row)) : row)));

    const refreshBoth = () => {
      liveProjects.refresh();
      liveUpdates.refresh();
    };

    value = {
      ...shared,
      loading: liveProjects.loading || liveUpdates.loading,
      error: liveProjects.error ?? liveUpdates.error,
      add: async (draft) => {
        const row = await insertProject(draft);
        liveProjects.setRows((rows) => withProject(rows, row));
        liveProjects.refresh();
        return row;
      },
      edit: async (project, draft) => {
        try {
          const saved = await updateProject(project.id, draft);
          liveProjects.setRows((rows) => withProject(rows, saved));
        } finally {
          liveProjects.refresh();
        }
      },
      postUpdate: async (project, draft) => {
        if (!spaceId) {
          throw new Error('Sign in first.');
        }
        try {
          const added = await insertProjectUpdate(spaceId, project.id, draft);
          const ofProject = [added, ...(updatesByProject.get(project.id) ?? [])];
          liveUpdates.setRows((rows) => [added, ...rows]);
          // The bar moves at once; the database's own number follows with the reload.
          changeProject(project.id, (row) => withUpdatesCounted(row, ofProject));
        } finally {
          refreshBoth();
        }
      },
      removeUpdate: async (update) => {
        const left = (updatesByProject.get(update.project_id) ?? []).filter((row) => row.id !== update.id);
        liveUpdates.setRows((rows) => rows.filter((row) => row.id !== update.id));
        changeProject(update.project_id, (row) => withUpdatesCounted(row, left));
        try {
          await deleteProjectUpdate(update);
        } finally {
          refreshBoth();
        }
      },
      // Ticks, removal requests and removals show on screen at once; the reload afterwards
      // puts things right if the database said no.
      setFinished: async (project, finished) => {
        changeProject(project.id, (row) => withFinishChange(row, { by: meId, on: finished, at: new Date().toISOString() }));
        try {
          const saved = await setProjectFinished(project.id, finished);
          liveProjects.setRows((rows) => withProject(rows, saved));
        } finally {
          liveProjects.refresh();
        }
      },
      setRemoval: async (project, remove) => {
        const changed = withProjectRemovalChange(project, { by: meId, remove, at: new Date().toISOString() });
        if (changed) {
          changeProject(project.id, () => changed);
        } else {
          liveProjects.setRows((rows) => rows.filter((row) => row.id !== project.id));
        }
        try {
          await setProjectRemoval(project.id, remove);
        } finally {
          refreshBoth();
        }
      },
    };
  }

  return <ProjectsContext value={value}>{children}</ProjectsContext>;
}
