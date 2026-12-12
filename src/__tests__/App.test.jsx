import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { preparePhoto, analyzePhoto } = vi.hoisted(() => ({
  preparePhoto: vi.fn(),
  analyzePhoto: vi.fn()
}));
vi.mock('../modules/imageModule.js', () => ({ preparePhoto }));
vi.mock('../modules/visionModule.js', () => ({ analyzePhoto }));
const { playChime } = vi.hoisted(() => ({ playChime: vi.fn() }));
vi.mock('../modules/chime.js', () => ({ playChime, primeAudio: vi.fn() }));

import App from '../App.jsx';

const steps = ['Wash the knife.', 'Throw away the towel.'].map((action, i) => ({
  id: `s${i + 1}`,
  action,
  thing: 'thing',
  minutes: 2,
  box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }
}));

const takePhoto = async (user) =>
  user.upload(
    screen.getByLabelText('Take a photo'),
    new File(['x'], 'room.jpg', { type: 'image/jpeg' })
  );

const button = (name) => screen.getByRole('button', { name });

// Photo, then past the whole-room view into the first step.
const startCleaning = async (user) => {
  await takePhoto(user);
  await user.click(await screen.findByRole('button', { name: 'Just give me the easiest' }));
};

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    preparePhoto.mockResolvedValue({ dataUrl: 'data:image/jpeg;base64,AAAA', width: 4, height: 3 });
    analyzePhoto.mockResolvedValue({ status: 'ok', note: '', steps });
  });

  it('opens on the whole room, and goes to whichever pin is tapped', async () => {
    const user = userEvent.setup();
    render(<App />);
    await takePhoto(user);

    expect(await screen.findByRole('heading', { name: 'Two things to do.' })).not.toHaveFocus();
    await user.click(button('2. thing'));
    expect(screen.getByText('Throw away the towel.')).toHaveFocus();

    await user.click(button('Done'));
    await user.click(button('Whole room'));
    expect(screen.getByRole('heading', { name: 'One thing left.' })).toHaveFocus();
    expect(button('Done: thing')).toBeDisabled();
  });

  it('circles one step at a time and finishes', async () => {
    const user = userEvent.setup();
    render(<App />);

    await startCleaning(user);
    expect(screen.getByText('Wash the knife.')).toBeInTheDocument();
    expect(screen.getByLabelText('Circled in the photo: thing')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Step 2 of 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));

    expect(screen.getByText('2 things done.')).toBeInTheDocument();
  });

  it('sends a skipped step to the back, and ends once everything left is skipped', async () => {
    const user = userEvent.setup();
    render(<App />);
    await startCleaning(user);

    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('Throw away the towel.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip' }));

    expect(screen.getByText('Stopping here is fine.')).toBeInTheDocument();
  });

  it('moves focus to the next instruction after Done and Skip', async () => {
    const user = userEvent.setup();
    render(<App />);
    await startCleaning(user);

    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('Throw away the towel.')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Wash the knife.')).toHaveFocus();
  });

  it('keeps a running timer across a reload', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await startCleaning(user);
    await user.click(button('Start a 2-minute timer'));
    first.unmount();

    render(<App />);

    expect(screen.getByRole('timer')).toHaveTextContent(/^(2:00|1:5\d)$/);
  });

  it('still chimes when the timer runs out in the whole-room view', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<App />);
    await startCleaning(user);
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']
    });
    try {
      await user.click(button('Start a 2-minute timer'));
      await user.click(button('Whole room'));
      act(() => vi.advanceTimersByTime(2 * 60 * 1000));
      expect(playChime).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('picks up where it left off after a reload', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await startCleaning(user);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    first.unmount();

    render(<App />);

    expect(screen.getByText('Throw away the towel.')).toBeInTheDocument();
  });

  it('shows the note when there is nothing to do', async () => {
    analyzePhoto.mockResolvedValue({ status: 'retake', note: 'Too dark. Try again.', steps: [] });
    const user = userEvent.setup();
    render(<App />);

    await takePhoto(user);

    expect(await screen.findByRole('status')).toHaveTextContent('Too dark. Try again.');
  });

  it('shows a failure and lets the person try again', async () => {
    analyzePhoto.mockRejectedValue(new Error('Analysis failed. Try again?'));
    const user = userEvent.setup();
    render(<App />);

    await takePhoto(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Analysis failed');
    expect(screen.getByLabelText('Take a photo')).toBeInTheDocument();
  });
});
