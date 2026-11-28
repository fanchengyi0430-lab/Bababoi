import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { Notice } from '@/components/ui/notice';
import { Radius, Spacing } from '@/constants/theme';
import { finishTicksOf, projectRemovalAsksOf, type ProjectRow } from '@/features/projects/projects';
import { useProjects } from '@/features/projects/projects-provider';
import { TwoTicks } from '@/features/todos/two-ticks';
import { useAccents } from '@/hooks/use-theme';
import { confirmThen } from '@/lib/confirm';
import { formatStamp } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { capital } from '@/lib/text';

/** " · Nov 27, 3:14 PM", or nothing when there is no time to show. */
function stamp(iso: string | null): string {
  return iso ? `  ·  ${formatStamp(iso)}` : '';
}

/**
 * The two "finished" ticks of a project, one each. It is finished once both are on, the same
 * way a to-do is; taking your own tick back opens it again.
 */
export function ProjectFinish({ project }: { project: ProjectRow }) {
  const projects = useProjects();
  const { meId, partnerName, hasPartner, myTint, partnerTint } = projects;
  const [problem, setProblem] = useState<string | null>(null);

  const ticks = finishTicksOf(project, meId);
  const partner = capital(partnerName);

  function tick(on: boolean) {
    setProblem(null);
    projects.setFinished(project, on).catch((error) => setProblem(friendlyError(error)));
  }

  function caption(): string {
    if (ticks.mine && ticks.theirs) {
      return `Finished together${stamp(project.finish_agreed_at)}. Take your tick back to carry on with it.`;
    }
    if (ticks.theirs) {
      return `${partner} ticked this as finished${stamp(project.finish_asked_at)}. Tap your tick if you agree.`;
    }
    if (!hasPartner) {
      return 'Finishing takes both your ticks. Invite your partner from Home.';
    }
    if (ticks.mine) {
      return `Your tick is on${stamp(project.finish_asked_at)}. Waiting for ${partnerName} to tap theirs.`;
    }
    return project.progress >= 1
      ? 'You reached the goal! Tap your tick to call it finished. It is finished once you have both tapped.'
      : 'Done with this project? Tap your tick. It is finished once you have both tapped.';
  }

  return (
    <Card style={styles.card}>
      <ThemedText type="heading">{ticks.mine && ticks.theirs ? 'Finished together' : 'Finished?'}</ThemedText>
      <TwoTicks
        kind="done"
        me={{ label: 'You', tint: myTint, on: ticks.mine }}
        partner={{ label: partner, tint: partnerTint, on: ticks.theirs }}
        onToggleMine={() => tick(!ticks.mine)}
        about={project.name}
      />
      <ThemedText type="small" themeColor="textSecondary" style={styles.caption}>
        {caption()}
      </ThemedText>
      {problem && <Notice tone="error">{problem}</Notice>}
    </Card>
  );
}

type ProjectRemovalProps = {
  project: ProjectRow;
  /** Called when your request was the second one: the project is being removed. */
  onRemoved: () => void;
};

/**
 * Removing a project takes both of you: one asks, the other agrees, and only then is it gone
 * for good, with its updates and their photos.
 */
export function ProjectRemoval({ project, onRemoved }: ProjectRemovalProps) {
  const projects = useProjects();
  const { meId, partnerName, hasPartner, myTint, partnerTint } = projects;
  const { peach } = useAccents();
  const [problem, setProblem] = useState<string | null>(null);

  const asks = projectRemovalAsksOf(project, meId);
  const partner = capital(partnerName);

  function ask(remove: boolean) {
    setProblem(null);
    projects.setRemoval(project, remove).catch((error) => setProblem(friendlyError(error)));
  }

  /** Your request on top of your partner's removes the project for good, so make sure first. */
  function agree() {
    confirmThen(
      'Remove this project for good?',
      'Its updates and their photos go with it, for both of you. This cannot be undone.',
      'Remove',
      () => {
        ask(true);
        onRemoved();
      },
    );
  }

  if (!asks.mine && !asks.theirs) {
    // Only your half of the asking: the project stays until your partner agrees.
    return hasPartner ? (
      <View style={styles.askRow}>
        <ChipButton title="Ask to remove this project" icon="bin" tint="peach" variant="outline" onPress={() => ask(true)} />
        {problem && <Notice tone="error">{problem}</Notice>}
      </View>
    ) : null;
  }

  return (
    <View style={[styles.removal, { backgroundColor: peach.soft }]}>
      <ThemedText type="small" style={styles.caption}>
        {asks.theirs
          ? `${partner} would like to remove this project${stamp(project.removal_asked_at)}. Tap your bin if you agree: it is then gone for good.`
          : `You asked to remove this project${stamp(project.removal_asked_at)}. It goes once ${partnerName} agrees. Tap your bin to change your mind.`}
      </ThemedText>
      <TwoTicks
        kind="remove"
        size="compact"
        me={{ label: 'You', tint: myTint, on: asks.mine }}
        partner={{ label: partner, tint: partnerTint, on: asks.theirs }}
        // Yours on top of theirs removes it; otherwise it only switches your half.
        onToggleMine={asks.theirs ? agree : () => ask(!asks.mine)}
        about={project.name}
      />
      {problem && <Notice tone="error">{problem}</Notice>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  caption: {
    textAlign: 'center',
  },
  askRow: {
    alignItems: 'center',
    gap: Spacing.two,
  },
  removal: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.large,
  },
});
