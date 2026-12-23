import { StyleSheet, View } from 'react-native';

import { MonthCalendar } from '@/components/month-calendar';
import { Chip, Section, Segmented } from '@/components/ui/primitives';
import { Spacing } from '@/constants/theme';
import { addDays, formatDayLabel, todayKey, type DateKey } from '@/domain/dates';
import { MEAL_SHORT_DE, type Meal } from '@/domain/diary';

export interface CopyTargetValue {
  date: DateKey;
  meal: Meal;
}

/** Wohin kopieren? Mahlzeit und Tag wählen. */
export function CopyTarget({
  value,
  onChange,
  meals,
}: {
  value: CopyTargetValue;
  onChange: (value: CopyTargetValue) => void;
  meals: readonly Meal[];
}) {
  const today = todayKey();
  return (
    <>
      <Section title="In welche Mahlzeit?">
        <Segmented
          options={meals.map((m) => ({ value: m, label: MEAL_SHORT_DE[m] }))}
          value={value.meal}
          onChange={(meal) => onChange({ ...value, meal })}
        />
      </Section>
      <Section title="An welchem Tag?">
        <View style={styles.chips}>
          {[-1, 0, 1].map((offset) => {
            const date = addDays(today, offset);
            return (
              <Chip
                key={offset}
                label={formatDayLabel(date, today)}
                selected={value.date === date}
                onPress={() => onChange({ ...value, date })}
              />
            );
          })}
        </View>
        <MonthCalendar value={value.date} onChange={(date) => onChange({ ...value, date })} />
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
