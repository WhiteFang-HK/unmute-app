import { Text, View } from 'react-native';

import { Chip, s } from '@/components/ui';
import { AGE_MAXES, AGE_MINS, CITIES } from '@/lib/constants';

/** Age band in 5-year steps. null = any. */
export function AgeBandPicker({
  min,
  max,
  onChange,
  color,
}: {
  min: number | null;
  max: number | null;
  onChange: (min: number | null, max: number | null) => void;
  color: string;
}) {
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.label}>Age from</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Any" selected={min === null} onPress={() => onChange(null, max)} color={color} />
        {AGE_MINS.map((a) => (
          <Chip
            key={a}
            label={a === 70 ? '70+' : String(a)}
            selected={min === a}
            color={color}
            // moving "from" past "to" clears "to"
            onPress={() => onChange(a, max !== null && max <= a ? null : max)}
          />
        ))}
      </View>
      <Text style={s.label}>Up to</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Any" selected={max === null} onPress={() => onChange(min, null)} color={color} />
        {AGE_MAXES.filter((a) => min === null || a > min).map((a) => (
          <Chip key={a} label={String(a)} selected={max === a} color={color} onPress={() => onChange(min, a)} />
        ))}
      </View>
    </View>
  );
}

/** Several cities, or none for "any". */
export function CityPicker({ value, onChange, color }: { value: string[]; onChange: (v: string[]) => void; color: string }) {
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.label}>Cities</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Any" selected={value.length === 0} onPress={() => onChange([])} color={color} />
        {CITIES.map((c) => (
          <Chip
            key={c}
            label={c}
            color={color}
            selected={value.includes(c)}
            onPress={() => onChange(value.includes(c) ? value.filter((x) => x !== c) : [...value, c])}
          />
        ))}
      </View>
    </View>
  );
}
