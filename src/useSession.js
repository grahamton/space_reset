/**
 * The whole flow: idle -> analyzing -> active -> complete.
 *
 * `queue` holds the ids still to do, current step first. Done removes it, skip
 * sends it to the back. Skipping every remaining step ends the session, so the
 * last one can't be deferred forever.
 */
import { useEffect, useRef, useState } from 'react';
import { preparePhoto } from './modules/imageModule.js';
import { analyzePhoto } from './modules/visionModule.js';
import { clearSession, loadSession, saveSession } from './modules/storageModule.js';

export const finishStep = (session) => ({
  ...session,
  queue: session.queue.slice(1),
  done: [...session.done, session.queue[0]],
  skips: 0,
  timer: null
});

export const skipStep = (session) => ({
  ...session,
  queue: [...session.queue.slice(1), session.queue[0]],
  skips: session.skips + 1,
  timer: null
});

export const isOver = (session) =>
  session.queue.length === 0 || session.skips >= session.queue.length;

export const useSession = () => {
  const [session, setSession] = useState(loadSession);
  const [pending, setPending] = useState(null); // photo being analyzed
  const [message, setMessage] = useState(null); // { kind: 'error' | 'note', text }
  // Bumped to ignore the answer to a request the person has cancelled.
  const requestRef = useRef(0);

  useEffect(() => {
    if (session) saveSession(session);
    else clearSession();
  }, [session]);

  const start = async (file) => {
    const request = ++requestRef.current;
    setMessage(null);
    setPending({});
    try {
      const photo = await preparePhoto(file);
      if (request !== requestRef.current) return;
      setPending({ photo });
      const result = await analyzePhoto(photo);
      if (request !== requestRef.current) return;
      if (result.steps.length === 0) {
        setMessage({ kind: 'note', text: result.note });
      } else {
        setSession({
          photo,
          steps: result.steps,
          queue: result.steps.map((step) => step.id),
          done: [],
          skips: 0
        });
      }
    } catch (error) {
      if (request !== requestRef.current) return;
      setMessage({ kind: 'error', text: error.message });
    }
    setPending(null);
  };

  const reset = () => {
    requestRef.current += 1;
    setPending(null);
    setMessage(null);
    setSession(null);
  };

  let phase = 'idle';
  if (pending) phase = 'analyzing';
  else if (session) phase = isOver(session) ? 'complete' : 'active';

  return {
    phase,
    session,
    pending,
    message,
    start,
    reset,
    // Kept with the session, so a reload doesn't lose a running timer.
    startTimer: (stepId, endsAt) => setSession((s) => ({ ...s, timer: { stepId, endsAt } })),
    done: () => setSession(finishStep),
    skip: () => setSession(skipStep)
  };
};
