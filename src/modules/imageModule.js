/**
 * Turns a camera photo into the one image the app uses: upright, at most
 * MAX_EDGE on its long side, as a JPEG data URL. The same pixels are sent to
 * Claude and shown on screen, so the boxes Claude returns line up. It's also
 * small enough to keep in localStorage if the page reloads mid-clean.
 */

export const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.82;

/** The largest size within MAX_EDGE that keeps the aspect ratio. Never upscales. */
export const fitWithin = (width, height, maxEdge = MAX_EDGE) => {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
};

/**
 * @param {File} file
 * @returns {Promise<{dataUrl: string, width: number, height: number}>}
 * @throws {Error} with a message suitable for display
 */
export const preparePhoto = async (file) => {
  let bitmap;
  try {
    // 'from-image' applies EXIF rotation, so portrait photos stay upright.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error("Couldn't open that photo. Try a different one.");
  }

  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY), width, height };
  } finally {
    bitmap.close?.();
  }
};
