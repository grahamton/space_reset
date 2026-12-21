/**
 * Where to put the photo on screen. A view is { x, y, k }: the photo's top left
 * corner in screen pixels, and its scale. Boxes are fractions of the photo.
 * `insets` is the space the text and buttons take at the top and bottom.
 */
const PIN_MARGIN = 36;
const PIN_GAP = 50;
const PIN_EDGE = 26; // a pin's radius, plus a little
const MIN_RING = 70;
const MAX_ZOOM = 1.8; // times the scale that fills the screen

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

// Along one axis: bring `focus` to `target` without showing past the photo's edge.
const place = (focus, target, photoLength, screenLength) =>
  photoLength <= screenLength
    ? (screenLength - photoLength) / 2
    : clamp(target - focus, screenLength - photoLength, 0);

const between = (screen, { top, bottom }) => Math.max(screen.height - top - bottom, 100);

/** The whole room: as large as it can be while every marked thing stays on screen. */
export const roomView = (photo, boxes, screen, insets) => {
  const height = between(screen, insets);
  const centers = boxes.map((box) => (box.x + box.w / 2) * photo.width);
  const left = Math.min(...centers);
  const right = Math.max(...centers);
  const contain = Math.min(screen.width / photo.width, height / photo.height);
  const showsAll = (screen.width - PIN_MARGIN * 2) / Math.max(right - left, 1);
  const k = Math.max(contain, Math.min(height / photo.height, showsAll));

  return {
    x: place(((left + right) / 2) * k, screen.width / 2, photo.width * k, screen.width),
    y: insets.top + (height - photo.height * k) / 2,
    k
  };
};

/** Zoomed in on one thing, with room around it. */
export const closeView = (photo, box, screen, insets) => {
  const height = between(screen, insets);
  // The ring is sqrt(2) times the box, so it takes in the corners.
  const ringWidth = box.w * photo.width * Math.SQRT2;
  const ringHeight = box.h * photo.height * Math.SQRT2;
  const contain = Math.min(screen.width / photo.width, height / photo.height);
  const cover = Math.max(screen.width / photo.width, screen.height / photo.height);
  const k = clamp(
    Math.min((screen.width * 0.9) / ringWidth, (height * 0.9) / ringHeight),
    contain,
    cover * MAX_ZOOM
  );
  const centerX = (box.x + box.w / 2) * photo.width * k;
  const centerY = (box.y + box.h / 2) * photo.height * k;

  return {
    x: place(centerX, screen.width / 2, photo.width * k, screen.width),
    y: insets.top + height / 2 - centerY,
    k
  };
};

/** The circle around a box, in photo pixels, never too small to see. */
export const ringFor = (photo, box, k) => {
  const width = Math.max(box.w * photo.width * Math.SQRT2, MIN_RING / k);
  const height = Math.max(box.h * photo.height * Math.SQRT2, MIN_RING / k);
  return {
    left: (box.x + box.w / 2) * photo.width - width / 2,
    top: (box.y + box.h / 2) * photo.height - height / 2,
    width,
    height
  };
};

/**
 * Screen positions for the numbered pins, nudged apart so each can be tapped,
 * and kept out from under the panels at the top and bottom.
 */
export const placePins = (photo, boxes, view, screen, insets) => {
  const pins = boxes.map((box) => ({
    x: view.x + (box.x + box.w / 2) * photo.width * view.k,
    y: view.y + (box.y + box.h / 2) * photo.height * view.k
  }));

  // A stack pinned against an edge spreads one way only, so it takes more passes.
  for (let pass = 0; pass < 60; pass += 1) {
    for (let i = 0; i < pins.length; i += 1) {
      for (let j = i + 1; j < pins.length; j += 1) {
        const dx = pins[j].x - pins[i].x;
        const dy = pins[j].y - pins[i].y;
        const distance = Math.hypot(dx, dy);
        if (distance >= PIN_GAP) continue;
        const push = (PIN_GAP - distance) / 2;
        const [ux, uy] = distance ? [dx / distance, dy / distance] : [1, 0];
        pins[i].x -= ux * push;
        pins[i].y -= uy * push;
        pins[j].x += ux * push;
        pins[j].y += uy * push;
      }
    }
    pins.forEach((pin) => {
      pin.x = clamp(pin.x, PIN_EDGE, screen.width - PIN_EDGE);
      pin.y = clamp(pin.y, insets.top + PIN_EDGE, screen.height - insets.bottom - PIN_EDGE);
    });
  }

  // On a short landscape screen the band between the panels can be too thin to
  // stack pins, and the clamp above undoes every vertical push. Spread any pins
  // still touching sideways, where there is room.
  for (let pass = 0; pass < 60; pass += 1) {
    for (let i = 0; i < pins.length; i += 1) {
      for (let j = i + 1; j < pins.length; j += 1) {
        const dx = pins[j].x - pins[i].x;
        const dy = pins[j].y - pins[i].y;
        if (Math.hypot(dx, dy) >= PIN_GAP) continue;
        const need = Math.sqrt(Math.max(PIN_GAP ** 2 - dy ** 2, 0)) - Math.abs(dx);
        const side = dx < 0 ? -1 : 1;
        pins[i].x -= (side * need) / 2;
        pins[j].x += (side * need) / 2;
      }
    }
    pins.forEach((pin) => {
      pin.x = clamp(pin.x, PIN_EDGE, screen.width - PIN_EDGE);
    });
  }
  return pins;
};
