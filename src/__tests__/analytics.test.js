import { describe, it, expect } from 'vitest';
import { startAnalytics } from '../modules/analytics.js';

const run = ({ hostname = 'space-reset.rainbowfetch.com', nav = {} } = {}) => {
  const added = [];
  const win = { location: { hostname } };
  const doc = { createElement: () => ({}), head: { append: (el) => added.push(el) } };
  return { started: startAnalytics({ win, nav, doc }), added, win };
};

describe('startAnalytics', () => {
  it('loads OpenPanel on the public address', () => {
    const { started, added, win } = run();
    expect(started).toBe(true);
    expect(added[0].src).toBe('https://openpanel.dev/op1.js');
    expect(win.op.q[0][0]).toBe('init');
  });

  it.each([
    ['another host', { hostname: 'localhost' }],
    ['Global Privacy Control', { nav: { globalPrivacyControl: true } }],
    ['Do Not Track', { nav: { doNotTrack: '1' } }],
  ])('stays off for %s', (_, options) => {
    const { started, added } = run(options);
    expect(started).toBe(false);
    expect(added).toHaveLength(0);
  });
});
