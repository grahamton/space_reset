import { useState } from 'react';
import { useSession } from './useSession.js';
import PhotoInput from './components/PhotoInput.jsx';
import MarkedPhoto from './components/MarkedPhoto.jsx';
import StepPanel from './components/StepPanel.jsx';
import Finished from './components/Finished.jsx';

const App = () => {
  const { phase, session, pending, message, start, reset, startTimer, done, skip } = useSession();
  // False on first display and after a reload, so focus isn't grabbed then.
  const [moved, setMoved] = useState(false);
  const move = (action) => () => {
    setMoved(true);
    action();
  };
  const restart = () => {
    setMoved(false);
    reset();
  };

  const current = phase === 'active' && session.steps.find((s) => s.id === session.queue[0]);

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-xl flex-col px-4 pb-6">
      <header className="flex h-14 items-center justify-between">
        <h1 className="text-base font-semibold">Space Reset</h1>
        {phase !== 'idle' && (
          <button onClick={restart} className="min-h-11 px-2 text-sm text-neutral-600 underline">
            {phase === 'analyzing' ? 'Cancel' : 'Start over'}
          </button>
        )}
      </header>

      <main className="flex flex-1 flex-col">
        {phase === 'idle' && (
          <div className="flex flex-1 flex-col justify-center gap-6">
            <p className="text-3xl font-semibold leading-tight">
              Take a photo of the mess. Get one thing to do.
            </p>
            {message && (
              <p
                role={message.kind === 'error' ? 'alert' : 'status'}
                className="border-l-4 border-neutral-900 pl-3"
              >
                {message.text}
              </p>
            )}
            <PhotoInput onPhoto={start} />
          </div>
        )}

        {phase === 'analyzing' && (
          <div className="flex flex-col gap-4">
            {pending.photo && <MarkedPhoto photo={pending.photo} />}
            <p role="status" className="animate-pulse text-lg">
              Looking at your photo…
            </p>
          </div>
        )}

        {phase === 'active' && (
          <div className="flex flex-1 flex-col gap-4">
            <MarkedPhoto photo={session.photo} box={current.box} label={current.thing} />
            <StepPanel
              key={current.id}
              step={current}
              number={session.done.length + 1}
              total={session.steps.length}
              endsAt={session.timer?.stepId === current.id ? session.timer.endsAt : null}
              focusOnMount={moved}
              onStartTimer={(endsAt) => startTimer(current.id, endsAt)}
              onDone={move(done)}
              onSkip={move(skip)}
            />
          </div>
        )}

        {phase === 'complete' && <Finished session={session} onRestart={restart} />}
      </main>
    </div>
  );
};

export default App;
