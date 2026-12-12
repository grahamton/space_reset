import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { closeView, placePins, ringFor, roomView } from '../modules/camera.js';
import StepPanel from './StepPanel.jsx';
import { playChime } from '../modules/chime.js';

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];
const GLIDE = 'duration-700 ease-in-out';

/** The size of an element, kept up to date. Returns [ref, size]. */
const useSize = (fallback) => {
  const [node, setNode] = useState(null);
  const [size, setSize] = useState(fallback);

  useLayoutEffect(() => {
    if (!node) return undefined;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = node;
      if (!width) return;
      setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return [setNode, size];
};

const RoomHeading = ({ left, started, focusOnMount }) => {
  const ref = useRef(null);
  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);

  return (
    <>
      <h2 ref={ref} tabIndex={-1} className="text-3xl font-semibold leading-tight">
        {NUMBERS[left] ?? left} {left === 1 ? 'thing' : 'things'} {started ? 'left' : 'to do'}.
      </h2>
      <p className="mt-1 text-neutral-400">Tap whichever one you can face.</p>
    </>
  );
};

/**
 * The cleaning screen. One photo underneath; the camera pulls back to show the
 * whole room with a numbered pin on each thing, or glides in to circle one.
 */
const Spotlight = ({
  session,
  focusOnMount,
  onPick,
  onRoom,
  onStartTimer,
  onDone,
  onSkip,
  onRestart
}) => {
  const { photo, steps, queue, done, inRoom } = session;
  const current = inRoom ? null : steps.find((step) => step.id === queue[0]);

  // The chime is scheduled here, not in StepPanel, so it still sounds after the
  // person goes back to the whole room. Done and Skip clear the timer.
  const endsAt = session.timer?.endsAt;
  useEffect(() => {
    const wait = endsAt ? endsAt - Date.now() : 0;
    // No timer, or it ran out while the app was closed: no late chime.
    if (wait <= 0) return undefined;
    const chime = setTimeout(playChime, wait);
    return () => clearTimeout(chime);
  }, [endsAt]);

  const [screenRef, screen] = useSize({ width: 390, height: 780 });
  const [topRef, top] = useSize({ width: 0, height: 110 });
  const [bottomRef, bottom] = useSize({ width: 0, height: 200 });

  const insets = { top: top.height, bottom: bottom.height };
  const boxes = steps.map((step) => step.box);
  const view = current
    ? closeView(photo, current.box, screen, insets)
    : roomView(photo, boxes, screen, insets);
  const pins = current ? [] : placePins(photo, boxes, view, screen, insets);
  // In the room view the circle opens out past the photo, so nothing is dimmed.
  const ring = current
    ? { ...ringFor(photo, current.box, view.k), borderWidth: 3 / view.k }
    : {
        left: -photo.width,
        top: -photo.height,
        width: photo.width * 3,
        height: photo.height * 3,
        borderWidth: 0
      };

  const easiest = () => {
    const remaining = steps.filter((step) => queue.includes(step.id));
    onPick(remaining.sort((a, b) => a.minutes - b.minutes)[0].id);
  };

  return (
    <div ref={screenRef} className="fixed inset-0 mx-auto max-w-xl overflow-hidden bg-black">
      <div
        className={`absolute left-0 top-0 origin-top-left transition-transform ${GLIDE}`}
        style={{
          width: photo.width,
          height: photo.height,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`
        }}
      >
        <img
          src={photo.dataUrl}
          width={photo.width}
          height={photo.height}
          alt="Your room"
          className="block h-full w-full max-w-none"
        />
        <div
          role={current ? 'img' : undefined}
          aria-label={current ? `Circled in the photo: ${current.thing}` : undefined}
          className={`pointer-events-none absolute rounded-[50%] border-solid border-white transition-all ${GLIDE}`}
          style={{
            ...ring,
            boxShadow: `0 0 0 ${Math.max(photo.width, photo.height) * 4}px rgba(0,0,0,0.6)`
          }}
        />
      </div>

      {current ? (
        <>
          <div ref={topRef} className="absolute inset-x-0 top-0 px-5 pb-2 pt-4">
            <div className="flex gap-1.5" aria-hidden="true">
              {steps.map((step, i) => (
                <div
                  key={step.id}
                  className={`h-1 flex-1 rounded-full ${i < done.length ? 'bg-white' : 'bg-white/30'}`}
                />
              ))}
            </div>
            <button
              onClick={onRoom}
              className="mt-3 min-h-11 rounded-full bg-black/70 px-5 text-sm font-semibold"
            >
              Whole room
            </button>
          </div>
          <div ref={bottomRef} className="absolute inset-x-0 bottom-0">
            <StepPanel
              key={current.id}
              step={current}
              number={done.length + 1}
              total={steps.length}
              endsAt={session.timer?.stepId === current.id ? session.timer.endsAt : null}
              focusOnMount={focusOnMount}
              onStartTimer={(endsAt) => onStartTimer(current.id, endsAt)}
              onDone={onDone}
              onSkip={onSkip}
            />
          </div>
        </>
      ) : (
        <>
          <div ref={topRef} className="absolute inset-x-0 top-0 bg-black px-6 pb-4 pt-6">
            <RoomHeading
              left={queue.length}
              started={done.length > 0}
              focusOnMount={focusOnMount}
            />
          </div>
          {steps.map((step, i) => {
            const isDone = done.includes(step.id);
            return (
              <button
                key={step.id}
                onClick={() => onPick(step.id)}
                disabled={isDone}
                aria-label={isDone ? `Done: ${step.thing}` : `${i + 1}. ${step.thing}`}
                className={`pin-in absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white text-lg font-bold shadow-lg ${isDone ? 'bg-white/25' : 'bg-black/75'}`}
                style={{ left: pins[i].x, top: pins[i].y }}
              >
                {isDone ? '✓' : i + 1}
              </button>
            );
          })}
          <div ref={bottomRef} className="absolute inset-x-0 bottom-0 bg-black px-6 pb-4 pt-4">
            <button
              onClick={easiest}
              className="min-h-14 w-full rounded-full bg-white text-lg font-semibold text-black"
            >
              Just give me the easiest
            </button>
            <button
              onClick={onRestart}
              className="mt-1 min-h-11 w-full text-sm text-neutral-400 underline"
            >
              Start over
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default Spotlight;
