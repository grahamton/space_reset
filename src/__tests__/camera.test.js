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
    const [a, b] = placePins(photo, [box(0.5, 0.5), box(0.5, 0.5)], view, screen.width);

    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(44);
  });
});
