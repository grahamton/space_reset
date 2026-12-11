import { useState } from 'react';
import { preparePhoto } from '../modules/imageModule.js';
import PhotoInput from './PhotoInput.jsx';

const Shot = ({ photo, caption }) => (
  <figure className="space-y-1">
    <img src={photo.dataUrl} alt={`Your room ${caption.toLowerCase()}`} className="rounded-2xl" />
    <figcaption className="text-sm text-neutral-400">{caption}</figcaption>
  </figure>
);

/** The payoff is seeing the difference. The after photo stays on the device. */
const Finished = ({ session, onRestart }) => {
  const [after, setAfter] = useState(null);
  const [error, setError] = useState(null);
  const count = session.done.length;

  const addAfter = async (file) => {
    try {
      setAfter(await preparePhoto(file));
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-3xl font-semibold leading-tight">
        {count === 0
          ? 'Stopping here is fine.'
          : `${count} ${count === 1 ? 'thing' : 'things'} done.`}
      </p>
      <Shot photo={session.photo} caption="Before" />
      {after && <Shot photo={after} caption="After" />}
      {error && <p role="alert">{error}</p>}
      {!after && count > 0 && <PhotoInput onPhoto={addAfter} label="Take an after photo" />}
      <button
        onClick={onRestart}
        className="min-h-14 rounded-full border border-neutral-500 text-lg font-semibold"
      >
        Start again
      </button>
    </div>
  );
};

export default Finished;
