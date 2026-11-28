import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { ChipButton } from '@/components/ui/chip-button';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import {
  DEFAULT_METRIC_NAME,
  editableNumber,
  formatAmount,
  formatChange,
  METRIC_NAME_MAX_LENGTH,
  parseAmount,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
  UNIT_MAX_LENGTH,
  type ProjectDraft,
  type ProjectRow,
  type UpdateMode,
} from '@/features/projects/projects';
import { friendlyError } from '@/lib/errors';

/** A keyboard with digits, a decimal point and a minus sign. */
export const NUMBER_KEYBOARD = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';

type ProjectFormProps = {
  /** The project being edited, or nothing when starting a new one. */
  project?: ProjectRow;
  /**
   * True when the project already has updates with numbers in them: how updates count can
   * then no longer be switched (the old numbers would suddenly mean something else).
   */
  modeLocked?: boolean;
  saveLabel: string;
  /** Saves what was filled in. Throws if that failed. */
  onSave: (draft: ProjectDraft) => Promise<void>;
  onCancel: () => void;
};

/**
 * The boxes for a project: its name, what you count and in what unit, where you start, where
 * you want to get to, and whether an update adds to the number or states the new total.
 */
export function ProjectForm({ project, modeLocked = false, saveLabel, onSave, onCancel }: ProjectFormProps) {
  const [name, setName] = useState(project?.name ?? '');
  const [metricName, setMetricName] = useState(
    project && project.metric_name !== DEFAULT_METRIC_NAME ? project.metric_name : '',
  );
  const [unit, setUnit] = useState(project?.unit ?? '');
  const [start, setStart] = useState(project ? editableNumber(project.start_value) : '0');
  const [target, setTarget] = useState(project ? editableNumber(project.target_value) : '');
  const [mode, setMode] = useState<UpdateMode>(project?.update_mode ?? 'add');
  const [description, setDescription] = useState(project?.description ?? '');
  const [saving, setSaving] = useState(false);
  // Problems are only pointed out once Save has been tried.
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const startValue = parseAmount(start);
  const targetValue = parseAmount(target);

  const nameError = name.trim() === '' ? 'Give the project a name.' : null;
  const startError = startValue === null ? 'Type a number, like 0 or 80.' : null;
  const targetError =
    targetValue === null
      ? 'Type the number you want to reach.'
      : startValue !== null && targetValue === startValue
        ? 'The goal has to be different from the start.'
        : null;

  const tidyUnit = unit.trim();
  // An example in the project's own unit, so the two choices are easy to tell apart.
  const example =
    mode === 'add'
      ? `Each update adds to the number: “${formatChange(3, tidyUnit)}”.`
      : `Each update states where the number stands now: “Now ${formatAmount(startValue !== null && targetValue !== null ? (startValue + targetValue) / 2 : 75, tidyUnit)}”.`;

  async function save() {
    setTried(true);
    if (saving || nameError || startError || targetError || startValue === null || targetValue === null) {
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      await onSave({ name, description, metricName, unit, startValue, targetValue, updateMode: mode });
    } catch (error) {
      setProblem(friendlyError(error));
      setSaving(false);
    }
  }

  return (
    <View style={styles.form}>
      <TextField
        label="Name"
        placeholder="Gym together, Save for Japan…"
        value={name}
        onChangeText={setName}
        maxLength={PROJECT_NAME_MAX_LENGTH}
        error={tried ? nameError : null}
        autoFocus={!project}
      />

      <View style={styles.pair}>
        <View style={styles.wide}>
          <TextField
            label="What you count"
            placeholder="Gym sessions, Savings…"
            value={metricName}
            onChangeText={setMetricName}
            maxLength={METRIC_NAME_MAX_LENGTH}
          />
        </View>
        <View style={styles.narrow}>
          <TextField
            label="Unit"
            placeholder="kg, $, pages"
            value={unit}
            onChangeText={setUnit}
            maxLength={UNIT_MAX_LENGTH}
            autoCapitalize="none"
          />
        </View>
      </View>

      <View style={styles.pair}>
        <View style={styles.half}>
          <TextField
            label="Start at"
            placeholder="0"
            value={start}
            onChangeText={setStart}
            keyboardType={NUMBER_KEYBOARD}
            maxLength={14}
            error={tried ? startError : null}
          />
        </View>
        <View style={styles.half}>
          <TextField
            label="Goal"
            placeholder="40"
            value={target}
            onChangeText={setTarget}
            keyboardType={NUMBER_KEYBOARD}
            maxLength={14}
            error={tried ? targetError : null}
          />
        </View>
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.inset}>
        The bar fills from the start to the goal. A goal below the start works too (80 kg down to 70 kg).
      </ThemedText>

      <View style={styles.group}>
        <ThemedText type="label" themeColor="textSecondary" style={styles.inset}>
          How an update counts
        </ThemedText>
        <View style={styles.chips}>
          <ChipButton
            title="Adds to it"
            tint={PillarTint.projects}
            variant={mode === 'add' ? 'filled' : 'outline'}
            selected={mode === 'add'}
            disabled={modeLocked && mode !== 'add'}
            onPress={() => setMode('add')}
          />
          <ChipButton
            title="States the new total"
            tint={PillarTint.projects}
            variant={mode === 'set' ? 'filled' : 'outline'}
            selected={mode === 'set'}
            disabled={modeLocked && mode !== 'set'}
            onPress={() => setMode('set')}
          />
        </View>
        <ThemedText type="small" themeColor="textSecondary" style={styles.inset}>
          {modeLocked ? `${example} This cannot be switched once updates carry numbers.` : example}
        </ThemedText>
      </View>

      <TextField
        label="Description (optional)"
        placeholder="Why this one, any rules, links…"
        value={description}
        onChangeText={setDescription}
        maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
        multiline
        style={styles.description}
      />

      {problem && <Notice tone="error">{problem}</Notice>}

      <View style={styles.buttons}>
        <Button title={saveLabel} onPress={save} loading={saving} style={styles.save} />
        <Button title="Cancel" variant="ghost" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  pair: {
    flexDirection: 'row',
    gap: Spacing.two + Spacing.one,
  },
  wide: {
    flex: 3,
    minWidth: 0,
  },
  narrow: {
    flex: 2,
    minWidth: 0,
  },
  half: {
    flex: 1,
    minWidth: 0,
  },
  group: {
    gap: Spacing.two,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  // Lines helper text up with the text inside the rounded fields.
  inset: {
    paddingHorizontal: Spacing.two,
  },
  // A box for several lines, rather than the one-line pill.
  description: {
    minHeight: 96,
    paddingTop: 14,
    paddingBottom: 14,
    borderRadius: Radius.medium,
    textAlignVertical: 'top',
  },
  buttons: {
    gap: Spacing.one,
  },
  save: {
    alignSelf: 'stretch',
  },
});
