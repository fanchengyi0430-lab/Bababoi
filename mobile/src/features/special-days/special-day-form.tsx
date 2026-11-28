import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { ChipButton } from '@/components/ui/chip-button';
import { MonthChoice } from '@/components/ui/month-choice';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { PillarTint, Spacing } from '@/constants/theme';
import {
  detailIn,
  draftProblems,
  KIND_LABELS,
  parseWholeNumber,
  SPECIAL_DAY_NAME_MAX_LENGTH,
  type SpecialDayDraft,
  type SpecialDayKind,
  type SpecialDayRow,
} from '@/features/special-days/special-days';
import { confirmThen } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { todayKey } from '@/lib/dates';

type SpecialDayFormProps = {
  /** The special day being changed, or nothing when adding one. */
  day?: SpecialDayRow;
  /** The month (1 to 12) and day a new one starts on. */
  startMonth?: number;
  startDay?: number | null;
  saveLabel: string;
  /** Saves what was filled in. Throws if that failed. */
  onSave: (draft: SpecialDayDraft) => Promise<void>;
  /** Removes the special day being changed. Throws if that failed. Left out when adding. */
  onRemove?: () => Promise<void>;
  onCancel: () => void;
};

const KINDS: SpecialDayKind[] = ['birthday', 'anniversary', 'other'];

const NAME_HINTS: Record<SpecialDayKind, string> = {
  birthday: 'Whose birthday?',
  anniversary: 'The day we met, Our wedding…',
  other: 'What is the day?',
};

/** The boxes for a special day: what it is, its name, its month and day, and the year it began. */
export function SpecialDayForm({ day, startMonth, startDay = null, saveLabel, onSave, onRemove, onCancel }: SpecialDayFormProps) {
  const today = todayKey();
  const thisYear = Number(today.slice(0, 4));

  const [name, setName] = useState(day?.name ?? '');
  const [kind, setKind] = useState<SpecialDayKind>(day?.kind ?? 'birthday');
  const [month, setMonth] = useState(day?.month ?? startMonth ?? Number(today.slice(5, 7)));
  const [dayText, setDayText] = useState(day ? String(day.day) : startDay ? String(startDay) : '');
  const [yearText, setYearText] = useState(day?.since_year ? String(day.since_year) : '');
  const [busy, setBusy] = useState<'saving' | 'removing' | null>(null);
  // Problems are only pointed out once Save has been tried.
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const problems = draftProblems({ name, month, day: dayText, sinceYear: yearText });
  const dayNumber = parseWholeNumber(dayText);
  const sinceYear = yearText.trim() === '' ? null : parseWholeNumber(yearText);

  // What the year adds, shown as it is typed: "This year: turns 28."
  const detail = sinceYear !== null && !problems.sinceYear ? detailIn({ kind, since_year: sinceYear }, thisYear) : null;
  const yearHint = detail
    ? `This year: ${detail}.`
    : kind === 'birthday'
      ? 'Optional. With the birth year, the calendar can say “turns 28”.'
      : 'Optional. With the year it began, the calendar can say “3 years”.';

  async function save() {
    setTried(true);
    if (busy || problems.name || problems.day || problems.sinceYear || dayNumber === null) {
      return;
    }
    setProblem(null);
    setBusy('saving');
    try {
      await onSave({ name, kind, month, day: dayNumber, sinceYear });
    } catch (error) {
      setProblem(friendlyError(error));
      setBusy(null);
    }
  }

  function remove() {
    if (!onRemove || busy) {
      return;
    }
    confirmThen('Remove this special day?', 'It comes off the calendar for both of you.', 'Remove', async () => {
      setProblem(null);
      setBusy('removing');
      try {
        await onRemove();
      } catch (error) {
        setProblem(friendlyError(error));
        setBusy(null);
      }
    });
  }

  return (
    <View style={styles.form}>
      <View style={styles.chips}>
        {KINDS.map((option) => (
          <ChipButton
            key={option}
            title={KIND_LABELS[option]}
            tint={PillarTint.journal}
            variant={kind === option ? 'filled' : 'outline'}
            selected={kind === option}
            onPress={() => setKind(option)}
          />
        ))}
      </View>

      <TextField
        label="Name"
        placeholder={NAME_HINTS[kind]}
        value={name}
        onChangeText={setName}
        maxLength={SPECIAL_DAY_NAME_MAX_LENGTH}
        error={tried ? problems.name : null}
      />

      <View style={styles.group}>
        <ThemedText type="label" themeColor="textSecondary" style={styles.inset}>
          Month
        </ThemedText>
        <MonthChoice chosen={month} tint={PillarTint.journal} onChoose={setMonth} />
      </View>

      <View style={styles.pair}>
        <View style={styles.half}>
          <TextField
            label="Day"
            placeholder="e.g. 14"
            value={dayText}
            onChangeText={setDayText}
            keyboardType="number-pad"
            maxLength={2}
            error={tried ? problems.day : null}
          />
        </View>
        <View style={styles.half}>
          <TextField
            label="Year it began"
            placeholder="e.g. 2021"
            value={yearText}
            onChangeText={setYearText}
            keyboardType="number-pad"
            maxLength={4}
            error={tried ? problems.sinceYear : null}
          />
        </View>
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.inset}>
        {`It comes round every year. ${yearHint}`}
      </ThemedText>

      {problem && <Notice tone="error">{problem}</Notice>}

      <View style={styles.buttons}>
        <Button title={saveLabel} onPress={save} loading={busy === 'saving'} disabled={busy === 'removing'} style={styles.save} />
        {onRemove && (
          <Button title="Remove it" variant="ghost" onPress={remove} loading={busy === 'removing'} disabled={busy === 'saving'} />
        )}
        <Button title="Cancel" variant="ghost" onPress={onCancel} disabled={busy !== null} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  group: {
    gap: Spacing.two,
  },
  pair: {
    flexDirection: 'row',
    gap: Spacing.two + Spacing.one,
  },
  half: {
    flex: 1,
    minWidth: 0,
  },
  // Lines helper text up with the text inside the rounded fields.
  inset: {
    paddingHorizontal: Spacing.two,
  },
  buttons: {
    gap: Spacing.one,
  },
  save: {
    alignSelf: 'stretch',
  },
});
