/** Keeps the clean in progress, so a reload or a locked phone doesn't lose it. */

const KEY = 'spaceReset.photoSession';

export const saveSession = (session) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
  } catch (error) {
    // Full or blocked storage only costs the ability to resume.
    console.warn('Could not save progress:', error);
  }
};

export const loadSession = () => {
  try {
    const session = JSON.parse(localStorage.getItem(KEY));
    const usable =
      session?.photo?.dataUrl && Array.isArray(session.steps) && Array.isArray(session.queue);
    return usable ? session : null;
  } catch {
    return null;
  }
};

export const clearSession = () => {
  try {
    localStorage.removeItem(KEY);
  } catch (error) {
    console.warn('Could not clear progress:', error);
  }
};
