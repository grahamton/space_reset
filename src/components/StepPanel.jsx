import { useEffect, useRef, useState } from 'react';
import { playChime, primeAudio } from '../modules/chime.js';

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const secondsUntil = (endsAt) => Math.max(0, Math.round((endsAt - Date.now()) / 1000));

/** The sheet for one step. The parent keys this by step id, so it remounts for each one. */
const StepPanel = ({ step, number, total, endsAt, focusOnMount, onStartTimer, onDone, onSkip }) => {
  const [left, setLeft] = useState(() => (endsAt ? secondsUntil(endsAt) : step.minutes * 60));
  const actionRef = useRef(null);

  // After Done or Skip the button that had focus is gone; move it to the new
  // instruction so keyboard and screen reader users hear what's next.
  useEffect(() => {
    if (focusOnMount) actionRef.current?.focus();
  }, [focusOnMount]);

  useEffect(() => {
    // Nothing to count, or it ran out while the app was closed: no late chime.
    if (!endsAt || secondsUntil(endsAt) === 0) return undefined;
    // Computed from the end time, so a throttled background tab stays accurate.
    const tick = () => {
      const seconds = secondsUntil(endsAt);
      setLeft(seconds);
      if (seconds === 0) {
        clearInterval(timer);
        playChime();
      }
    };
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [endsAt]);

  const startTimer = () => {
    primeAudio();
    setLeft(step.minutes * 60);
    onStartTimer(Date.now() + step.minutes * 60 * 1000);
  };

  return (
    <div className="space-y-2 rounded-t-3xl bg-black px-6 pb-6 pt-6">
      <p className="sr-only">
        Step {number} of {total}
      </p>
      <p ref={actionRef} tabIndex={-1} className="text-2xl font-semibold leading-snug">
        {step.action}
      </p>
      {endsAt ? (
        <p role="timer" className="flex min-h-11 items-center text-lg tabular-nums">
          {left > 0 ? clock(left) : "Time's up. Finish when you're ready."}
        </p>
      ) : (
        <button onClick={startTimer} className="min-h-11 text-neutral-400 underline">
          Start a {step.minutes}-minute timer
        </button>
      )}
      <div className="flex gap-3 pt-2">
        <button
          onClick={onSkip}
          className="min-h-14 w-28 rounded-full border border-neutral-500 text-lg font-semibold"
        >
          Skip
        </button>
        <button
          onClick={onDone}
          className="min-h-14 flex-1 rounded-full bg-white text-lg font-semibold text-black"
        >
          Done
        </button>
      </div>
    </div>
  );
};

export default StepPanel;
