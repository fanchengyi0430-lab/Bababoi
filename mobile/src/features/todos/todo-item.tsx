import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { ExpandableText } from '@/components/ui/expandable-text';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { PillarTint, Radius, Spacing, type AccentName } from '@/constants/theme';
import { NudgeButton } from '@/features/notifications/nudge-button';
import { TodoComments } from '@/features/todos/todo-comments';
import { TodoEditor } from '@/features/todos/todo-editor';
import {
  BIN_SIZE,
  canEdit,
  canRemoveUnfinished,
  dueLabel,
  dueOf,
  isOverdue,
  removalAsksOf,
  ticksOf,
  type TodoRow,
} from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { TwoTicks } from '@/features/todos/two-ticks';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useAccents } from '@/hooks/use-theme';
import { confirmThen } from '@/lib/confirm';
import { formatStamp, todayKey } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { capital } from '@/lib/text';

type TodoItemProps = {
  todo: TodoRow;
  /**
   * The page it is shown on. The to-do page is where the two "done" ticks are worked; the
   * journal shows a finished to-do and is where the two of you can agree to remove it.
   */
  place: 'todos' | 'journal';
};

/**
 * One to-do, as a card: its title, due date, location, description, who added it and when, the two ticks
 * (one each: both on means finished), and its comments.
 */
export function TodoItem({ todo, place }: TodoItemProps) {
  const { meId, nameOf, partnerName, hasPartner, myTint, partnerTint, todoBin, journalBin, setDone, setRemoval } = useTodos();
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const { peach } = useAccents();

  const ticks = ticksOf(todo, meId);
  const finished = ticks.mine && ticks.theirs;
  const asks = removalAsksOf(todo, meId);
  const removalAsked = asks.mine || asks.theirs;

  const due = dueOf(todo);
  const overdue = due !== null && !finished && isOverdue(due, todayKey());
  const addedBy = nameOf(todo.created_by);
  const partner = capital(partnerName);

  // A to-do that has just been finished stays on the to-do page for a moment, then fades away
  // (it is in the journal from then on).
  const leaving = place === 'todos' && finished;
  const fade = useFadeAway(leaving);

  /** Switches your own tick, and shows a plain sentence if that could not be saved. */
  function tick(done: boolean) {
    setProblem(null);
    setDone(todo, done).catch((error) => setProblem(friendlyError(error)));
  }

  /** Asks to remove this to-do, or takes that back. */
  function askRemoval(remove: boolean) {
    setProblem(null);
    setRemoval(todo, remove).catch((error) => setProblem(friendlyError(error)));
  }

  /**
   * For a tap that puts this to-do in a recycle bin straight away. A bin that is already full
   * loses its oldest to-do for good when that happens, so say so first.
   */
  function moveToBin() {
    const bin = finished ? journalBin : todoBin;
    const oldest = bin[BIN_SIZE - 1];
    if (!oldest) {
      askRemoval(true);
      return;
    }
    confirmThen(
      'The recycle bin is full',
      `Removing this one pushes "${oldest.title}" out of the bin, and that one is then gone for good.`,
      'Remove',
      () => askRemoval(true),
    );
  }

  const canRemoveHere = place === 'todos' ? !finished && canRemoveUnfinished(todo, meId) : !removalAsked;
  // Only the person who added it can change its words, and only on the to-do page.
  const canEditHere = place === 'todos' && canEdit(todo, meId);

  /** The line under the two ticks: where "done" stands, in words. */
  function doneCaption(): string {
    if (finished) {
      if (place === 'todos') {
        return 'Finished together! Off to the Journal.';
      }
      const first = nameOf(todo.marked_done_by);
      const second = nameOf(todo.agreed_by);
      return first && second
        ? `Finished together${stamp(todo.finished_at)}. ${capital(first)} ticked first, then ${second}.`
        : `Finished${stamp(todo.finished_at)}.`;
    }
    if (ticks.theirs) {
      return `${partner} ticked it${stamp(todo.marked_done_at)}. Add your tick to finish it together.`;
    }
    if (!hasPartner) {
      return 'A to-do takes both your ticks to finish. Invite your partner from Home.';
    }
    if (ticks.mine) {
      return `Your tick is on${stamp(todo.marked_done_at)}. Waiting for ${partnerName} to tick too.`;
    }
    return 'Tap your tick when it is done. It is finished once you have both ticked.';
  }

  return (
    <Animated.View style={{ opacity: fade }}>
      <Card style={styles.card}>
        {editing && canEditHere ? (
          <TodoEditor todo={todo} onDone={() => setEditing(false)} />
        ) : (
          <View style={styles.top}>
            <View style={styles.text}>
              <ThemedText type="heading">{todo.title}</ThemedText>

              {(due || todo.location !== '') && (
                <View style={styles.chips}>
                  {due && (
                    <InfoChip
                      icon="due"
                      label={overdue ? `${dueLabel(due)} · overdue` : dueLabel(due)}
                      tint={overdue ? 'peach' : PillarTint.todos}
                    />
                  )}
                  {todo.location !== '' && <InfoChip icon="place" label={todo.location} tint={PillarTint.todos} />}
                </View>
              )}

              {todo.description !== '' && <ExpandableText text={todo.description} />}

              <ThemedText type="small" themeColor="textSecondary">
                {addedBy ? `Added by ${addedBy}  ·  ` : 'Added  ·  '}
                {formatStamp(todo.created_at)}
                {todo.edited_at ? `\nEdited  ·  ${formatStamp(todo.edited_at)}` : ''}
              </ThemedText>
            </View>

            <NudgeButton what="todo" id={todo.id} about={todo.title} />

            {canEditHere && <IconButton icon="edit" label={`Edit: ${todo.title}`} onPress={() => setEditing(true)} size={32} />}

            {canRemoveHere && (
              <IconButton
                icon="bin"
                label={place === 'todos' ? `Move to the recycle bin: ${todo.title}` : `Ask to remove from the journal: ${todo.title}`}
                // On the to-do page it goes at once. In the journal this is only your half of the asking.
                onPress={place === 'todos' ? moveToBin : () => askRemoval(true)}
                size={32}
              />
            )}
          </View>
        )}

        <View style={styles.ticks}>
          <TwoTicks
            kind="done"
            size={place === 'journal' ? 'compact' : 'regular'}
            me={{ label: 'You', tint: myTint, on: ticks.mine }}
            partner={{ label: partner, tint: partnerTint, on: ticks.theirs }}
            onToggleMine={finished ? undefined : () => tick(!ticks.mine)}
            about={todo.title}
          />
          <ThemedText type="small" themeColor="textSecondary" style={styles.caption}>
            {doneCaption()}
          </ThemedText>
        </View>

        {place === 'journal' && removalAsked && (
          <View style={[styles.removal, { backgroundColor: peach.soft }]}>
            <ThemedText type="small" style={styles.caption}>
              {asks.theirs
                ? `${partner} would like to take this out of the journal${stamp(todo.removal_asked_at)}. Tap your bin if you agree.`
                : `You asked to take this out of the journal${stamp(todo.removal_asked_at)}. It goes once ${partnerName} agrees. Tap your bin to change your mind.`}
            </ThemedText>
            <TwoTicks
              kind="remove"
              size="compact"
              me={{ label: 'You', tint: myTint, on: asks.mine }}
              partner={{ label: partner, tint: partnerTint, on: asks.theirs }}
              // Yours on top of theirs sends it to the bin; otherwise it only switches your half.
              onToggleMine={asks.theirs ? moveToBin : () => askRemoval(!asks.mine)}
              about={todo.title}
            />
          </View>
        )}

        {problem && <Notice tone="error">{problem}</Notice>}

        <TodoComments todo={todo} />
      </Card>
    </Animated.View>
  );
}

/** " · Nov 27, 3:14 PM", or nothing when there is no time to show. */
function stamp(iso: string | null): string {
  return iso ? `  ·  ${formatStamp(iso)}` : '';
}

// How long a just-finished to-do stays fully on show before it starts to fade, and how long the
// fade takes. Together they fit inside the moment the to-do page keeps it (see the provider).
const FADE_AFTER_MS = 1900;
const FADE_MS = 550;

/** 1, until `leaving` turns true; then, after a pause, it eases down to 0. */
function useFadeAway(leaving: boolean): Animated.Value {
  const reduceMotion = useReduceMotion();
  const [fade] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!leaving || reduceMotion) {
      return;
    }
    const motion = Animated.timing(fade, {
      toValue: 0,
      delay: FADE_AFTER_MS,
      duration: FADE_MS,
      easing: Easing.in(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    });
    motion.start();

    return () => {
      motion.stop();
      fade.setValue(1);
    };
  }, [fade, leaving, reduceMotion]);

  return fade;
}

/** A small tinted label with an icon: the due date, the location. */
function InfoChip({ icon, label, tint }: { icon: AppIconName; label: string; tint: AccentName }) {
  const { soft, strong } = useAccents()[tint];

  return (
    <View style={[styles.infoChip, { backgroundColor: soft }]}>
      <AppIcon name={icon} size={14} tint={strong} />
      <ThemedText type="smallBold" style={[styles.infoText, { color: strong }]}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
    padding: Spacing.three + Spacing.one,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.one,
  },
  text: {
    flex: 1,
    gap: Spacing.one + Spacing.half,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one + Spacing.half,
  },
  infoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one,
    maxWidth: '100%',
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one,
    borderRadius: Radius.pill,
  },
  infoText: {
    flexShrink: 1,
  },
  ticks: {
    gap: Spacing.two,
  },
  caption: {
    textAlign: 'center',
  },
  removal: {
    gap: Spacing.two,
    padding: Spacing.two + Spacing.one,
    borderRadius: Radius.medium,
  },
});
