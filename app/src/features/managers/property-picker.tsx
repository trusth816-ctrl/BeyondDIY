import { View } from 'react-native';

import { AppText, Button, Checkbox } from '@/components/ui';
import type { PropertyOption } from './api';

/** Tick the properties a manager looks after. */
export function PropertyPicker({ options, selected, onChange }: { options: PropertyOption[]; selected: string[]; onChange: (ids: string[]) => void }) {
  if (options.length === 0) {
    return <AppText variant="small">You have no properties yet. Add one first, then give the manager access.</AppText>;
  }
  const all = options.every((o) => selected.includes(o.id));
  return (
    <View>
      {options.map((o) => (
        <View key={o.id} style={{ marginBottom: 4 }}>
          <Checkbox
            checked={selected.includes(o.id)}
            label={o.label}
            onChange={(v) => onChange(v ? [...selected, o.id] : selected.filter((id) => id !== o.id))}
          />
          <AppText variant="small" style={{ marginLeft: 34, marginTop: -4 }}>
            {o.detail}
          </AppText>
        </View>
      ))}
      {options.length > 1 ? (
        <Button label={all ? 'Untick all' : 'Tick all'} kind="secondary" onPress={() => onChange(all ? [] : options.map((o) => o.id))} />
      ) : null}
    </View>
  );
}
