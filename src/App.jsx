import { useState } from 'react';
import { useSession } from './useSession.js';
import PhotoInput from './components/PhotoInput.jsx';
import Spotlight from './components/Spotlight.jsx';
import Finished from './components/Finished.jsx';

const App = () => {
  const { phase, session, pending, message, start, reset, startTimer, pick, showRoom, done, skip } =
    useSession();
  // False on first display and after a reload, so focus isn't grabbed then.
  const [moved, setMoved] = useState(false);
  const move =
    (action) =>
    (...args) => {
      setMoved(true);
      action(...args);
    };
  const restart = () => {
    setMoved(false);
    reset();
  };

  if (phase === 'active') {
    return (
      <main>
        <h1 className="sr-only">Space Reset</h1>
        <Spotlight
          session={session}
          focusOnMount={moved}
          onPick={move(pick)}
          onRoom={move(showRoom)}
          onStartTimer={startTimer}
          onDone={move(done)}
          onSkip={move(skip)}
          onRestart={restart}
        />
      </main>
    );
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-xl flex-col px-4 pb-6">
      <header className="flex h-14 items-center justify-between">
        <h1 className="text-base font-semibold">Space Reset</h1>
        {phase !== 'idle' && (
          <button onClick={restart} className="min-h-11 px-2 text-sm text-neutral-400 underline">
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
                className="border-l-4 border-white pl-3"
              >
                {message.text}
              </p>
            )}
            <PhotoInput onPhoto={start} />
          </div>
        )}

        {phase === 'analyzing' && (
          <div className="flex flex-col gap-4">
            {pending.photo && (
              <img
                src={pending.photo.dataUrl}
                width={pending.photo.width}
                height={pending.photo.height}
                alt="Your room"
                className="mx-auto h-auto max-h-[70dvh] w-auto max-w-full rounded-2xl"
              />
            )}
            <p role="status" className="animate-pulse text-lg">
              Looking at your photo…
            </p>
          </div>
        )}

        {phase === 'complete' && <Finished session={session} onRestart={restart} />}
      </main>
    </div>
  );
};

export default App;
