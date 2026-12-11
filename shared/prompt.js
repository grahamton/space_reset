/**
 * The one instruction sent to Claude with the photo.
 *
 * Deliberately short: Claude can work out what happened in a room by looking.
 * The rules kept here protect someone when it goes wrong (safety, privacy) or
 * describe what the app needs back. Weak or unwanted steps are filtered
 * afterwards in steps.js rather than fenced off with more prompt.
 */

/** Claude proposes up to this many; the filter shows fewer. */
export const MAX_CANDIDATES = 8;

export const buildPrompt = ({ width, height }) =>
  [
    "Someone with ADHD just took this photo and wants help cleaning up. Work out what happened here and what they'd be glad to have done.",
    `List up to ${MAX_CANDIDATES} possible steps, most useful first, each about one thing you can circle in the photo. A separate filter picks the best few, and fewer honest steps beat made-up ones.`,
    'Furniture, rugs, decor and stocked food stay where they are.',
    "Keep every step safe to do standing on the floor: no climbing or reaching overhead, never leave a knife loose in water, and don't open or throw out a bag or container whose contents you can't see.",
    "Don't mention anyone in the photo, or give them a job.",
    'If the photo is too dark or blurry, or is not a room, say "retake". If there is nothing worth doing, say "tidy".',
    '',
    `The photo is ${width} x ${height} pixels. Give each box in absolute pixel coordinates.`
  ].join('\n');
