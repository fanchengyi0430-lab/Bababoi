import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { ChipButton } from '@/components/ui/chip-button';
import { IconButton } from '@/components/ui/icon-button';
import { TextField } from '@/components/ui/text-field';
import { Fonts, PillarTint, Radius, Spacing } from '@/constants/theme';
import { DuePicker } from '@/features/todos/due-picker';
import { DESCRIPTION_MAX_LENGTH, dueLabel, LOCATION_MAX_LENGTH, type Due } from '@/features/todos/todos';
import { useAccents } from '@/hooks/use-theme';

type TodoDetailFieldsProps = {
  due: Due | null;
  onDueChange: (due: Due | null) => void;
  location: string;
  onLocationChange: (location: string) => void;
  description: string;
  onDescriptionChange: (description: string) => void;
};

/**
 * The optional parts of a to-do, as you fill them in: a due date (a chip that opens the date
 * picker), a location (a chip you type into) and a description. Used both when adding a to-do
 * and when editing one.
 */
export function TodoDetailFields({
  due,
  onDueChange,
  location,
  onLocationChange,
  description,
  onDescriptionChange,
}: TodoDetailFieldsProps) {
  const [pickingDue, setPickingDue] = useState(false);

  return (
    <>
      <View style={styles.chips}>
        <View style={styles.due}>
          <ChipButton
            icon="due"
            title={due ? dueLabel(due) : 'Due date'}
            tint={PillarTint.todos}
            variant={due ? 'filled' : 'outline'}
            onPress={() => setPickingDue(true)}
          />
          {due && <IconButton icon="close" label="Remove the due date" size={32} onPress={() => onDueChange(null)} />}
        </View>

        <LocationField value={location} onChange={onLocationChange} />
      </View>

      <TextField
        label="Description"
        hideLabel
        placeholder="Description (optional). Links can go here."
        value={description}
        onChangeText={onDescriptionChange}
        maxLength={DESCRIPTION_MAX_LENGTH}
        multiline
        style={styles.description}
      />

      <DuePicker
        visible={pickingDue}
        value={due}
        onClose={() => setPickingDue(false)}
        onChange={(next) => {
          onDueChange(next);
          setPickingDue(false);
        }}
      />
    </>
  );
}

/**
 * Where the to-do happens, as plain words you type: "the sports shop", "Mum's place". It looks
 * like the due-date chip beside it (an outline while empty, filled once it says something), but
 * you write straight into it. The words are not looked up on any map.
 */
function LocationField({ value, onChange }: { value: string; onChange: (location: string) => void }) {
  const { soft, strong } = useAccents()[PillarTint.todos];
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.location,
        { borderColor: focused ? strong : soft, backgroundColor: value !== '' && !focused ? soft : 'transparent' },
      ]}>
      <AppIcon name="place" size={16} tint={strong} />
      <TextInput
        accessibilityLabel="Location"
        placeholder="Location"
        // The chip's own colour, a little faded.
        placeholderTextColor={`${strong}B3`}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        maxLength={LOCATION_MAX_LENGTH}
        returnKeyType="done"
        style={[styles.locationInput, { color: strong }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
  },
  due: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  // The same shape as a chip button, with a box to type in.
  location: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    flexGrow: 1,
    flexBasis: 110,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
  locationInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 0,
    fontFamily: Fonts.bodyBold,
    fontSize: 14,
    // A browser draws its own focus ring; the chip's border already shows focus.
    outlineWidth: 0,
  },
  // A box for several lines, rather than the one-line pill.
  description: {
    minHeight: 96,
    paddingTop: 14,
    paddingBottom: 14,
    borderRadius: Radius.medium,
    textAlignVertical: 'top',
  },
});
