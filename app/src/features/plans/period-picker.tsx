import { ChoiceChips } from '@/components/form';
import { formatBps } from '@/lib/money';
import type { Discount } from './api';
import { PERIOD_LABEL, type Period } from './pricing';

/** Monthly, 3, 6 or 12 months, with the discount shown on each. */
export function PeriodPicker({ discounts, value, onChange }: { discounts: Discount[]; value: Period; onChange: (p: Period) => void }) {
  return (
    <ChoiceChips
      label="How often to pay"
      value={value}
      onChange={onChange}
      options={discounts.map((d) => ({
        value: d.period,
        label: d.discountBps > 0 ? `${PERIOD_LABEL[d.period]} · ${formatBps(d.discountBps)} off` : PERIOD_LABEL[d.period],
      }))}
    />
  );
}
