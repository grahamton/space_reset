/**
 * Sends a prepared photo to the worker. Transport only: the worker holds the
 * keys and owns the prompt.
 */

// Same-origin by default: the Vite proxy in dev, and in production the worker
// serves the app itself. VITE_WORKER_URL is only for hosting the app elsewhere.
const ENDPOINT = import.meta.env.VITE_WORKER_URL
  ? `${import.meta.env.VITE_WORKER_URL.replace(/\/$/, '')}/api/missions`
  : '/api/missions';

/**
 * @param {{dataUrl: string, width: number, height: number}} photo
 * @returns {Promise<{status: 'ok'|'retake'|'tidy', note: string, steps: object[]}>}
 * @throws {Error} with a message suitable for display
 */
export const analyzePhoto = async ({ dataUrl, width, height }) => {
  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: dataUrl.split(',')[1],
        mimeType: 'image/jpeg',
        width,
        height
      })
    });
  } catch {
    throw new Error("Can't connect right now. Check your internet, then try again.");
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || 'Something went wrong reading your photo. Try again.');
  }
  if (!Array.isArray(payload.steps)) {
    throw new Error('Something went wrong reading your photo. Try again.');
  }
  return payload;
};
