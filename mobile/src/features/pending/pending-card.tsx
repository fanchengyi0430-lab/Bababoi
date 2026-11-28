import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { IconBadge } from '@/components/ui/icon-badge';
import { Notice } from '@/components/ui/notice';
import { Radius, Spacing } from '@/constants/theme';
import { NudgeButton } from '@/features/notifications/nudge-button';
import { usePending, type PendingItem } from '@/features/pending/use-pending';
import { useAccents, useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { capital } from '@/lib/text';
import { usePeople } from '@/lib/people';

/** How many of a group show before "Show all". */
const SHOWN_AT_FIRST = 4;

/**
 * "Pending", at the top of Home: everything that takes both of you and that one of you has
 * already started. What waits for you comes first, each with a way to answer or to go and
 * look; what waits for your partner sits under it, folded away until asked for, each with a
 * bell to nudge them about it.
 */
export function PendingCard() {
  const { forYou, forPartner, loading } = usePending();
  const { partnerName, hasPartner } = usePeople();
  const { soft, strong } = useAccents().pink;
  const theme = useTheme();
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const nothing = forYou.length === 0 && forPartner.length === 0;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <ThemedText type="heading" style={styles.title}>
          Pending
        </ThemedText>
        {forYou.length > 0 && (
          <View style={[styles.count, { backgroundColor: strong }]}>
            <ThemedText type="smallBold" style={{ color: theme.backgroundElement }}>
              {forYou.length}
            </ThemedText>
          </View>
        )}
      </View>

      {nothing ? (
        <ThemedText type="small" themeColor="textSecondary">
          {loading
            ? 'Loading…'
            : hasPartner
              ? 'Nothing is waiting on either of you. Ticks, favourite hearts and removals that need the other person show up here.'
              : 'Ticks, favourite hearts and removals that need both of you show up here once your partner has joined.'}
        </ThemedText>
      ) : (
        <>
          {problem && <Notice tone="error">{problem}</Notice>}

          <Group
            label={forYou.length > 0 ? 'Waiting for you' : 'Nothing is waiting for you'}
            items={forYou}
            onProblem={setProblem}
          />

          {forPartner.length > 0 && (
            <View style={[styles.partner, { borderTopColor: theme.border }]}>
              <Pressable
                accessibilityRole="button"
                aria-expanded={partnerOpen}
                onPress={() => setPartnerOpen((open) => !open)}
                hitSlop={6}
                style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
                <View style={[styles.dot, { backgroundColor: soft }]}>
                  <AppIcon name="waiting" size={14} tint={strong} />
                </View>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.title}>
                  {`Waiting for ${partnerName}  ·  ${forPartner.length}`}
                </ThemedText>
                <AppIcon name={partnerOpen ? 'collapse' : 'expand'} size={20} color="textSecondary" />
              </Pressable>
              {partnerOpen && <Group items={forPartner} onProblem={setProblem} nudgeable />}
            </View>
          )}
        </>
      )}
    </Card>
  );
}

type GroupProps = {
  label?: string;
  items: PendingItem[];
  onProblem: (problem: string | null) => void;
  /** These wait for your partner: each gets a bell. */
  nudgeable?: boolean;
};

function Group({ label, items, onProblem, nudgeable = false }: GroupProps) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOWN_AT_FIRST);

  return (
    <View style={styles.group}>
      {label && (
        <ThemedText type="label" themeColor="textSecondary">
          {label}
        </ThemedText>
      )}
      {shown.map((item) => (
        <Row key={item.key} item={item} onProblem={onProblem} nudgeable={nudgeable} />
      ))}
      {items.length > SHOWN_AT_FIRST && (
        <ChipButton
          title={all ? 'Show fewer' : `Show all ${items.length}`}
          variant="outline"
          onPress={() => setAll((shownAll) => !shownAll)}
          style={styles.more}
        />
      )}
    </View>
  );
}

type RowProps = { item: PendingItem; onProblem: (problem: string | null) => void; nudgeable: boolean };

function Row({ item, onProblem, nudgeable }: RowProps) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const { answer } = item;

  async function run() {
    if (!answer || busy) {
      return;
    }
    onProblem(null);
    setBusy(true);
    try {
      await answer.run();
    } catch (error) {
      onProblem(friendlyError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.row, { backgroundColor: theme.backgroundInput }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${capital(item.title)}. ${item.detail}. Open`}
        onPress={item.open}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
        <IconBadge icon={item.icon} tint={item.tint} size={36} />
        <View style={styles.rowText}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {item.title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {item.detail}
          </ThemedText>
        </View>
        {!answer && !nudgeable && <AppIcon name="next" size={20} color="textSecondary" />}
      </Pressable>
      {answer && <ChipButton title={answer.label} icon={answer.icon} tint={item.tint} onPress={run} loading={busy} />}
      {nudgeable && <NudgeButton what={item.nudge.what} id={item.nudge.id} about={item.title} size={36} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  title: {
    flex: 1,
  },
  count: {
    minWidth: 26,
    height: 26,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  group: {
    gap: Spacing.two,
  },
  more: {
    alignSelf: 'flex-start',
  },
  partner: {
    gap: Spacing.two + Spacing.one,
    paddingTop: Spacing.two + Spacing.one,
    borderTopWidth: 1,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  dot: {
    width: 24,
    height: 24,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.two,
    borderRadius: Radius.medium,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.half,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  pressed: {
    opacity: 0.7,
  },
});
