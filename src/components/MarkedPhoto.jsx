// The smallest ellipse that takes in a box's corners is sqrt(2) times its size.
const PADDING = Math.SQRT2;
const MIN_SIZE = 0.08;

const circleStyle = ({ x, y, w, h }) => {
  const width = Math.max(w * PADDING, MIN_SIZE);
  const height = Math.max(h * PADDING, MIN_SIZE);
  return {
    left: `${(x + w / 2 - width / 2) * 100}%`,
    top: `${(y + h / 2 - height / 2) * 100}%`,
    width: `${width * 100}%`,
    height: `${height * 100}%`,
    // The big shadow dims everything outside the circle.
    boxShadow: '0 0 0 2px rgba(0,0,0,0.7), 0 0 0 200vmax rgba(0,0,0,0.5)'
  };
};

/** The photo, with the current thing circled when there is one. */
const MarkedPhoto = ({ photo, box, label }) => (
  <div className="flex justify-center">
    <div className="relative overflow-hidden rounded-lg">
      <img
        src={photo.dataUrl}
        width={photo.width}
        height={photo.height}
        alt="Your room"
        className="block h-auto max-h-[60dvh] w-auto max-w-full"
      />
      {box && (
        <div
          role="img"
          aria-label={`Circled in the photo: ${label}`}
          className="pointer-events-none absolute rounded-[50%] border-4 border-white transition-all duration-500"
          style={circleStyle(box)}
        />
      )}
    </div>
  </div>
);

export default MarkedPhoto;
