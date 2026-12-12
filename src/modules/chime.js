/**
 * A short two-note chime for when a step's timer runs out, synthesized so there
 * is no audio file. Browsers only allow sound after a tap, so call primeAudio
 * from the button that starts the timer.
 */

let context = null;

export const primeAudio = () => {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    context ??= new AudioContextClass();
    if (context.state === 'suspended') context.resume();
    return context;
  } catch {
    return null;
  }
};

export const playChime = () => {
  const audio = primeAudio();
  if (!audio) return;
  [
    { frequency: 587.33, start: 0 },
    { frequency: 783.99, start: 0.14 }
  ].forEach(({ frequency, start }) => {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const begin = audio.currentTime + start;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, begin);
    gain.gain.linearRampToValueAtTime(0.16, begin + 0.02);
    gain.gain.linearRampToValueAtTime(0, begin + 0.3);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(begin);
    oscillator.stop(begin + 0.32);
  });
};
