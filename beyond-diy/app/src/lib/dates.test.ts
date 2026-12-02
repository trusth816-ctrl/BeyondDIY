/// <reference types="node" />
/** Tests for UK date handling. Run with: npm test */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { daysUntil, expiryState, isoToUk, maskDate, ukToIso } from './dates';

describe('UK dates', () => {
  it('adds slashes while typing', () => {
    assert.equal(maskDate('0'), '0');
    assert.equal(maskDate('011'), '01/1');
    assert.equal(maskDate('01122026'), '01/12/2026');
    assert.equal(maskDate('01/12/2026'), '01/12/2026');
    assert.equal(maskDate('011220269999'), '01/12/2026');
  });

  it('converts real dates and refuses impossible ones', () => {
    assert.equal(ukToIso('01/12/2026'), '2026-12-01');
    assert.equal(ukToIso('29/02/2028'), '2028-02-29'); // leap year
    assert.equal(ukToIso('29/02/2027'), null);
    assert.equal(ukToIso('31/04/2026'), null);
    assert.equal(ukToIso('00/01/2026'), null);
    assert.equal(ukToIso('12/13/2026'), null);
    assert.equal(ukToIso('1/12/2026'), null);
    assert.equal(ukToIso(''), null);
  });

  it('shows stored dates the UK way', () => {
    assert.equal(isoToUk('2026-12-01'), '01/12/2026');
    assert.equal(isoToUk(null), '');
  });

  it('marks expiry: amber when due within 60 days or expired, teal when fine', () => {
    const plus = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
    assert.equal(daysUntil(plus(10)), 10);
    assert.equal(expiryState(plus(10)).tone, 'attention');
    assert.match(expiryState(plus(10)).label, /Due in 10 days/);
    assert.equal(expiryState(plus(-3)).tone, 'attention');
    assert.match(expiryState(plus(-3)).label, /Expired/);
    assert.equal(expiryState(plus(400)).tone, 'teal');
    assert.equal(expiryState(null).tone, 'grey');
  });
});
