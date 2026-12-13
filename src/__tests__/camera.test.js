import { describe, it, expect } from 'vitest';
import { closeView, placePins, roomView } from '../modules/camera.js';

const photo = { width: 1600, height: 1200 };
const screen = { width: 390, height: 780 };
const insets = { top: 100, bottom: 200 };
const box = (x, y) => ({ x, y, w: 0.1, h: 0.1 });

const onScreen = (view, b) => view.x + (b.x + b.w / 2) * photo.width * view.k;

describe('camera', () => {
  it('keeps every marked thing on screen in the room view', () => {
    const boxes = [box(0.05, 0.5), box(0.85, 0.5)];
    const view = roomView(photo, boxes, screen, insets);

    for (const b of boxes) {
      expect(onScreen(view, b)).toBeGreaterThan(0);
      expect(onScreen(view, b)).toBeLessThan(screen.width);
    }
  });

  it('zooms in and centres the chosen thing', () => {
    const target = box(0.45, 0.45);
    const view = closeView(photo, target, screen, insets);

    expect(view.k).toBeGreaterThan(roomView(photo, [target], screen, insets).k);
    expect(onScreen(view, target)).toBeCloseTo(screen.width / 2);
  });

  it('nudges overlapping pins far enough apart to tap', () => {
    const view = roomView(photo, [box(0.5, 0.5)], screen, insets);
    const [a, b] = placePins(photo, [box(0.5, 0.5), box(0.5, 0.5)], view, screen, insets);

    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(44);
  });

  it('keeps a cluster of pins out from under the bottom panel', () => {
    const portrait = { width: 1200, height: 1600 };
    const panels = { top: 140, bottom: 150 };
    const boxes = [0.82, 0.85, 0.88, 0.91, 0.94].map((y) => ({ x: 0.48, y, w: 0.04, h: 0.04 }));
    const view = roomView(portrait, boxes, screen, panels);
    const pins = placePins(portrait, boxes, view, screen, panels);

    pins.forEach((pin, i) => {
      expect(pin.y).toBeGreaterThanOrEqual(panels.top + 22);
      expect(pin.y).toBeLessThanOrEqual(screen.height - panels.bottom - 22);
      for (const other of pins.slice(i + 1)) {
        expect(Math.hypot(pin.x - other.x, pin.y - other.y)).toBeGreaterThanOrEqual(44);
      }
    });
  });

  it('spreads pins sideways when a short landscape screen has no room to stack them', () => {
    const landscape = { width: 780, height: 390 };
    const panels = { top: 140, bottom: 150 };
    const boxes = [0.4, 0.45, 0.5, 0.55, 0.6].map((y) => ({ x: 0.48, y, w: 0.04, h: 0.04 }));
    const view = roomView(photo, boxes, landscape, panels);
    const pins = placePins(photo, boxes, view, landscape, panels);

    pins.forEach((pin, i) => {
      expect(pin.x).toBeGreaterThanOrEqual(22);
      expect(pin.x).toBeLessThanOrEqual(landscape.width - 22);
      for (const other of pins.slice(i + 1)) {
        expect(Math.hypot(pin.x - other.x, pin.y - other.y)).toBeGreaterThanOrEqual(44);
      }
    });
  });
});
