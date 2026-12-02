/// <reference types="node" />
/**
 * Tests for the report checks (emergency, urgency, category and tips).
 * Run with:  npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { descriptionError, detectUrgent, guessCategory, timeline, triage } from './triage';

describe('Emergencies are spotted whatever category was picked', () => {
  it('gas smell goes to Gas, with no home tips', () => {
    const t = triage('plumbing', 'There is a smell of gas in the hall');
    assert.equal(t.emergencyKind, 'gas');
    assert.equal(t.category, 'gas');
    assert.deepEqual(t.tips, []);
    assert.ok(t.safetyLine);
  });
  it('CO alarm goes to Gas', () => {
    assert.equal(triage('not_sure', 'The CO alarm is going off').category, 'gas');
  });
  it('sparks go to Electrical', () => {
    const t = triage('appliances', 'Sparks came out of the socket behind the fridge');
    assert.equal(t.emergencyKind, 'sparks');
    assert.equal(t.category, 'electrical');
  });
  it('water near electrics is an emergency', () => {
    assert.equal(triage('plumbing', 'Water is leaking onto the light fitting').emergencyKind, 'flooding_electrics');
  });
  it('a ticked emergency box gives no home tips', () => {
    const t = triage('plumbing', 'Something is very wrong in the kitchen', true);
    assert.deepEqual(t.tips, []);
    assert.equal(t.urgent, false);
  });
});

describe('Ordinary reports', () => {
  it('a dripping pipe is plumbing with safe tips', () => {
    const t = triage('plumbing', 'Water is dripping from the pipe under the kitchen sink');
    assert.equal(t.emergencyKind, null);
    assert.equal(t.category, 'plumbing');
    assert.equal(t.suggestedCategory, null);
    assert.ok(t.tips.length > 0);
    assert.equal(t.safetyLine, null);
  });
  it('suggests a better category but keeps the one picked', () => {
    const t = triage('painting', 'Black mould spots on the bedroom ceiling');
    assert.equal(t.category, 'painting');
    assert.equal(t.suggestedCategory, 'damp_mould');
  });
  it('gives no DIY tips when the words point to electrics', () => {
    const t = triage('not_sure', 'The fuse keeps tripping when I use the kettle');
    assert.equal(t.suggestedCategory, 'electrical');
    assert.deepEqual(t.tips, []);
    assert.ok(t.safetyLine);
  });
  it('no hot water is urgent', () => assert.equal(triage('heating', 'We have no hot water since last night').urgent, true));
  it('an oil leak is urgent (same rule as the database)', () => assert.equal(detectUrgent('There is a heating oil leak at the tank'), true));
  it('a peeling wall is not urgent', () => assert.equal(triage('painting', 'Paint is peeling in the hall').urgent, false));
  it('guesses drainage before plumbing for a blocked toilet', () => assert.equal(guessCategory('The toilet is blocked'), 'drainage'));
});

describe('Description rules', () => {
  it('too short', () => assert.ok(descriptionError('leak')));
  it('fine', () => assert.equal(descriptionError('Leaking tap in bathroom'), null));
  it('too long', () => assert.ok(descriptionError('x'.repeat(2001))));
});

describe('Timeline', () => {
  const base = { reportedAt: 'Today, 14:02', declineReason: null, byLandlordSide: false, isEmergency: false };
  it('waiting for the landlord', () => {
    const s = timeline({ ...base, status: 'awaiting_approval', jobStatus: null });
    assert.equal(s.find((x) => x.state === 'now')?.title, 'Waiting for your landlord');
  });
  it('declined shows the reason and stops', () => {
    const s = timeline({ ...base, status: 'declined', jobStatus: null, declineReason: 'Booked for spring' });
    assert.equal(s.at(-1)?.state, 'stopped');
    assert.equal(s.at(-1)?.detail, 'Booked for spring');
  });
  it('finding a tradesperson after approval', () => {
    const s = timeline({ ...base, status: 'approved', jobStatus: 'dispatching' });
    assert.equal(s.find((x) => x.state === 'now')?.title, 'Finding a tradesperson');
  });
  it('closed job: everything done', () => {
    const s = timeline({ ...base, status: 'approved', jobStatus: 'closed', triageOutcome: 'visit_needed' });
    assert.ok(s.every((x) => x.state === 'done'));
  });
  it('accepted job: the video call comes first', () => {
    const s = timeline({ ...base, status: 'approved', jobStatus: 'accepted' });
    assert.equal(s.find((x) => x.state === 'now')?.title, 'Video call with the tradesperson');
  });
  it('after "visit needed", the quote is next', () => {
    const s = timeline({ ...base, status: 'approved', jobStatus: 'accepted', triageOutcome: 'visit_needed' });
    assert.equal(s.find((x) => x.state === 'now')?.title, 'Quote from the tradesperson');
  });
  it('fixed on the call waits for confirmation', () => {
    const s = timeline({ ...base, status: 'approved', jobStatus: 'video_fix_pending', triageOutcome: 'fixed_on_call' });
    assert.equal(s.at(-1)?.title, 'Fixed on the video call? Please confirm');
  });
  it('"couldn\u2019t agree" is NOT shown as fixed, and the tenant is told', () => {
    const s = timeline({ ...base, status: 'approved', jobStatus: 'settled_by_dispute_rule', triageOutcome: 'visit_needed' });
    assert.equal(s.at(-1)?.state, 'stopped');
    assert.match(s.at(-1)?.detail ?? '', /ask your landlord again/);
    assert.ok(!s.some((x) => x.title === 'Visit and repair' && x.state === 'done'));
  });
});
