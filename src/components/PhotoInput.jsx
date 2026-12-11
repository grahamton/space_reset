import { useEffect, useRef } from 'react';

const PhotoInput = ({ onPhoto, label = 'Take a photo' }) => {
  const cameraRef = useRef(null);
  const libraryRef = useRef(null);

  const take = (input) => {
    const file = input?.files?.[0];
    if (!file) return;
    input.value = '';
    onPhoto(file);
  };

  // Android Chrome sometimes skips the change event when the camera app hands
  // back a photo, until the next tap. Check again when the page is visible.
  useEffect(() => {
    let timer;
    const recheck = () => {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        take(cameraRef.current);
        take(libraryRef.current);
      }, 500);
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  });

  return (
    <div className="flex flex-col gap-3">
      <label className="flex min-h-14 cursor-pointer items-center justify-center rounded-lg bg-neutral-900 text-lg font-semibold text-white focus-within:outline focus-within:outline-2 focus-within:outline-offset-2">
        {label}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => take(e.target)}
        />
      </label>
      <label className="flex min-h-11 cursor-pointer items-center justify-center text-neutral-600 underline focus-within:outline focus-within:outline-2">
        Choose a saved photo
        <input
          ref={libraryRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => take(e.target)}
        />
      </label>
    </div>
  );
};

export default PhotoInput;
