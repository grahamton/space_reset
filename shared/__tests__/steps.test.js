import { describe, it, expect } from 'vitest';
import { buildJudgeRequest, goesNowhere, pickSteps, MAX_STEPS } from '../steps.js';

const step = (action, extra = {}) => ({
  action,
  thing: 'thing',
  where_now: 'on the floor',
  where_to: 'the cupboard',
  ...extra
});

const answersFor = (steps, overrides = {}) => {
  const { questions } = buildJudgeRequest({ scene: 'A room.', steps });
  return Object.fromEntries(
    Object.entries(questions).map(([id, q]) => [
      id,
      overrides[id] ?? (q.type === 'choice' ? { choice: 'put_away' } : { noul: 0.05 })
    ])
  );
};

describe('buildJudgeRequest', () => {
  it('asks five questions per step and leaves the box out of the state', () => {
    const { state, questions } = buildJudgeRequest({
      scene: 'A kitchen.',
      steps: [step('Wash the pot.', { box: { x1: 1 }, minutes: 2 })]
    });

    expect(Object.keys(questions)).toHaveLength(5);
    expect(state.steps[0]).not.toHaveProperty('box');
    expect(questions.s0__unsafe.instructions).toContain('steps[0]');
  });
});

describe('goesNowhere', () => {
  it('catches moving something to where it already is', () => {
    expect(
      goesNowhere(step('Move the pots to the sink.', { where_now: 'In the sink', where_to: 'in sink' }))
    ).toBe(true);
  });

  it('allows a move that also does some work', () => {
    const inSink = { where_now: 'in the sink', where_to: 'in the sink' };
    expect(goesNowhere(step('Put the pots in the sink and wash them.', inSink))).toBe(false);
  });

  it('allows washing something and leaving it in place', () => {
    expect(
      goesNowhere(step('Wash the pots.', { where_now: 'in the sink', where_to: 'in the sink' }))
    ).toBe(false);
  });
});

describe('pickSteps', () => {
  it('orders hazards first and shows at most five', () => {
    const steps = Array.from({ length: 7 }, (_, i) => step(`Step ${i}`));
    const { kept } = pickSteps(steps, answersFor(steps, { s6__kind: { choice: 'hazard' } }));

    expect(kept).toHaveLength(MAX_STEPS);
    expect(kept.map((s) => s.action).slice(0, 3)).toEqual(['Step 6', 'Step 0', 'Step 1']);
  });

  it('drops flagged and cosmetic steps, with the reasons', () => {
    const steps = [step('A'), step('B'), step('C')];
    const { kept, dropped } = pickSteps(
      steps,
      answersFor(steps, { s0__unsafe: { noul: 0.9 }, s1__kind: { choice: 'cosmetic' } })
    );

    expect(kept.map((s) => s.action)).toEqual(['C']);
    expect(dropped.map((d) => d.reasons)).toEqual([['unsafe'], ['cosmetic']]);
  });

  it('is stricter about throwing things away than about the other rules', () => {
    const steps = [step('A')];
    const flagged = (rule) => pickSteps(steps, answersFor(steps, { [`s0__${rule}`]: { noul: 0.45 } }));

    expect(flagged('bad_discard').kept).toHaveLength(0);
    expect(flagged('not_mess').kept).toHaveLength(1);
  });

  it("keeps Claude's order when there are no answers", () => {
    const steps = [step('A'), step('B')];
    expect(pickSteps(steps, null).kept.map((s) => s.action)).toEqual(['A', 'B']);
  });
});
