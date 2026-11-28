/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { disputeSplit, formatBps, formatPence, parsePounds, pctRound, withCommission } from './money';

describe('Money', () => {
  it('rounds half up like the database', () => {
    assert.equal(pctRound(8000, 800), 640);
    assert.equal(pctRound(2470, 800), 198); // 197.6 -> 198
    assert.equal(pctRound(2800, 800), 224);
    assert.equal(pctRound(125, 400), 5); // 5.0
    assert.equal(pctRound(1, 5000), 1); // 0.5 -> 1 (half up)
  });
  it('matches the design example: £80 at 8%', () => {
    assert.deepEqual(withCommission(8000, 800), { subtotal: 8000, commission: 640, total: 8640 });
  });
  it('matches the dispute example: keep £28.00, refund £58.40', () => {
    assert.deepEqual(disputeSplit(8000, 8640, 3500, 800), { kept: 2800, tradesperson: 2576, platform: 224, refunded: 5840 });
  });
  it('formats pounds', () => {
    assert.equal(formatPence(8640), '£86.40');
    assert.equal(formatPence(5), '£0.05');
    assert.equal(formatPence(125000), '£1,250.00');
  });
  it('formats percentages', () => {
    assert.equal(formatBps(800), '8%');
    assert.equal(formatBps(750), '7.5%');
  });
  it('reads typed amounts without float errors', () => {
    assert.equal(parsePounds('80'), 8000);
    assert.equal(parsePounds('£80.5'), 8050);
    assert.equal(parsePounds('0.29'), 29);
    assert.equal(parsePounds('1,250.00'), 125000);
    assert.equal(parsePounds('0'), null);
    assert.equal(parsePounds('12.345'), null);
    assert.equal(parsePounds('-5'), null);
    assert.equal(parsePounds('abc'), null);
    assert.equal(parsePounds('100001'), null);
  });
});
