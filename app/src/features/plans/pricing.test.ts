import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { agencyMonthly, monthlyWithExtras, parsePriceAllowZero, periodTotal, poundsInput } from './pricing';

test('yearly Growth: £9.99 x 12 less 20% = £95.90 (same as the database test L4)', () => {
  assert.equal(periodTotal(999, 12, 2000), 9590);
});

test('3 months less 5% and 6 months less 10%', () => {
  assert.equal(periodTotal(999, 3, 500), 2847); // 2997 x 0.95 = 2847.15
  assert.equal(periodTotal(2499, 6, 1000), 13495); // 14994 x 0.9 = 13494.6 -> half up
});

test('monthly and free plans', () => {
  assert.equal(periodTotal(2499, 1, 0), 2499);
  assert.equal(periodTotal(0, 12, 2000), 0);
});

test('agency: £1.50 per property with a £29 minimum', () => {
  assert.equal(agencyMonthly(2, 150, 2900), 2900);
  assert.equal(agencyMonthly(19, 150, 2900), 2900); // £28.50 -> minimum
  assert.equal(agencyMonthly(30, 150, 2900), 4500);
  assert.equal(agencyMonthly(-5, 150, 2900), 2900);
});

test('HMO Pro extras above the limit', () => {
  assert.equal(monthlyWithExtras(4999, 40, 40, 150), 4999);
  assert.equal(monthlyWithExtras(4999, 45, 40, 150), 4999 + 750);
  assert.equal(monthlyWithExtras(999, 9, 5, null), 999);
});

test('admin price input allows zero and rejects nonsense', () => {
  assert.equal(parsePriceAllowZero('0'), 0);
  assert.equal(parsePriceAllowZero('£9.99'), 999);
  assert.equal(parsePriceAllowZero('1,250'), 125000);
  assert.equal(parsePriceAllowZero('9.999'), null);
  assert.equal(parsePriceAllowZero('-1'), null);
  assert.equal(parsePriceAllowZero('abc'), null);
  assert.equal(poundsInput(999), '9.99');
  assert.equal(poundsInput(2900), '29');
  assert.equal(poundsInput(null), '');
});
