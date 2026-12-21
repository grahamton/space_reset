// Page views and outgoing links only, through rainbowfetch's OpenPanel project.
// Nothing about photos or steps is sent. Off for privacy signals, and anywhere
// but the public address (local development and previews are not visits).
const HOST = 'space-reset.rainbowfetch.com';
const CLIENT_ID = 'dbbe5f03-7162-4756-8b6b-8b6d72a9f486';

export function startAnalytics({ win = window, nav = navigator, doc = document } = {}) {
  if (win.location.hostname !== HOST) return false;
  if (nav.globalPrivacyControl || nav.doNotTrack === '1' || win.doNotTrack === '1') return false;

  win.op =
    win.op ||
    function () {
      (win.op.q = win.op.q || []).push([].slice.call(arguments));
    };
  win.op('init', { clientId: CLIENT_ID, trackScreenViews: true, trackOutgoingLinks: true });
  const sdk = doc.createElement('script');
  sdk.src = 'https://openpanel.dev/op1.js';
  sdk.async = true;
  doc.head.append(sdk);
  return true;
}
