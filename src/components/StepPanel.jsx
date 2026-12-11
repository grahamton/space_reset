import { useEffect, useRef, useState } from 'react';
import { playChime, primeAudio } from '../modules/chime.js';

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const secondsUntil = (endsAt) => Math.max(0, Math.round((endsAt - Date.now()) / 1000));

/** One step. The parent keys this by step id, so it remounts for each one. */
const StepPanel = ({
  step,
  number,
  total,
  endsAt,
  focusOnMount,
  onStartTimer,
  onDone,
  onSkip
}) => {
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
    <div className="flex flex-1 flex-col justify-between gap-4">
      <div className="space-y-2">
        <p className="text-sm text-neutral-600">
          Step {number} of {total}
        </p>
        <p ref={actionRef} tabIndex={-1} className="text-2xl font-semibold leading-snug">
          {step.action}
        </p>
        {endsAt ? (
          <p role="timer" className="text-lg tabular-nums">
            {left > 0 ? clock(left) : "Time's up. Finish when you're ready."}
          </p>
        ) : (
          <button onClick={startTimer} className="min-h-11 text-neutral-600 underline">
            Start a {step.minutes}-minute timer
          </button>
        )}
      </div>
      <div className="flex gap-3">
        <button
          onClick={onDone}
          className="min-h-14 flex-[2] rounded-lg bg-neutral-900 text-lg font-semibold text-white"
        >
          Done
        </button>
        <button
          onClick={onSkip}
          className="min-h-14 flex-1 rounded-lg border-2 border-neutral-300 text-lg"
        >
          Skip
        </button>
      </div>
    </div>
  );
};

export default StepPanel;
