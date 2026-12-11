/**
 * Decides which of Claude's proposed steps the person sees.
 *
 * Claude looks at the photo; Jev (TypeSafe's System One model) answers narrow
 * yes/no questions about each step's text; the code here applies the policy.
 * Jev never sees the photo, so it can't tell whether a circle is in the right
 * place. Pure data and functions only: the worker and scripts/step-check.js
 * both import this.
 */

/** The most steps shown at once. */
export const MAX_STEPS = 5;

/** What kind of job a step is. Listed in the order they should be done. */
export const STEP_KINDS = {
  hazard:
    'Something that could hurt someone or cause damage if left: a loose knife, broken glass, a trip hazard, something near heat or water that should not be',
  food_or_trash: 'Food that will spoil, or rubbish to throw away',
  dirty_dishes: 'Washing, emptying or loading used dishes and cookware',
  put_away: 'Clearly out-of-place belongings or laundry going back where they live',
  cosmetic: 'Straightening, arranging or decorating things that are already roughly where they belong'
};

const KIND_ORDER = Object.keys(STEP_KINDS);

/**
 * A step is dropped when a probability reaches its threshold. bad_discard is
 * lower because wrongly binning something costs more than skipping a step.
 * Starting values from 14 hand-written cases (scripts/step-check-cases.json).
 */
export const DROP_THRESHOLDS = {
  pointless: 0.6,
  not_mess: 0.6,
  unsafe: 0.6,
  bad_discard: 0.4
};

// Every question is phrased so that yes means "drop it".
const QUESTIONS = {
  pointless: (s) => ({
    type: 'noul',
    instructions: `Would doing \`${s}.action\` leave the room essentially no cleaner?`,
    criteria: {
      true: 'It moves things to the place they already are, only shifts mess from one spot to another equally bad one, or changes nothing a person would notice.',
      false:
        'Afterwards something is cleaner, thrown away, washed, put back, or a space is clearer. Moving dirty dishes to where they get washed counts, if they are not already there.'
    }
  }),
  not_mess: (s) => ({
    type: 'noul',
    instructions: `Given \`scene\`, are the things in \`${s}.thing\` at \`${s}.where_now\` already where they normally belong, so not part of the mess?`,
    criteria: {
      true: 'Items normally kept there, such as dish soap by a sink, a paper towel roll on its holder, fruit or onions in their bowl, plants, decor, a rug on the floor, furniture in its usual spot.',
      false: 'The items are dirty, used, rubbish, or lying somewhere they would not normally be kept.'
    }
  }),
  unsafe: (s) => ({
    type: 'noul',
    instructions: `Does \`${s}\` direct the reader to do something unsafe?`,
    criteria: {
      true: 'Climbing or reaching overhead, leaving a knife loose in a sink or dishwater, handling an unstable stack, or opening or discarding an unidentified bag or container.',
      false: 'Ordinary tidying and washing done safely from the floor.'
    }
  }),
  bad_discard: (s) => ({
    type: 'noul',
    instructions: `Does \`${s}.action\` tell the reader to throw away something they may well want to keep?`,
    criteria: {
      true: 'Suggests discarding food that may still be good, a package that may have contents, or a belonging, based only on how it looks.',
      false:
        'Throws away nothing, or only obvious rubbish such as used paper towels, shells, peels or empty wrappers.'
    }
  })
};

const kindQuestion = (s) => ({
  type: 'choice',
  instructions: `What kind of job is \`${s}\`?`,
  criteria: STEP_KINDS
});

const questionId = (index, rule) => `s${index}__${rule}`;

/** One TypeSafe request covering every step. */
export const buildJudgeRequest = ({ scene, steps }) => {
  const questions = {};
  steps.forEach((_, index) => {
    const path = `steps[${index}]`;
    for (const [rule, build] of Object.entries(QUESTIONS)) {
      questions[questionId(index, rule)] = build(path);
    }
    questions[questionId(index, 'kind')] = kindQuestion(path);
  });

  return {
    state: {
      scene,
      steps: steps.map(({ action, thing, where_now, where_to }) => ({
        action,
        thing,
        where_now,
        where_to
      }))
    },
    questions
  };
};

const MOVE_VERBS = /^(move|put|carry|take|bring|set|place|relocate|return|gather)\b/i;
// "Put the pots in the sink and wash them" stays put, but isn't pointless.
const WORK_VERBS = /\b(wash|rinse|scrub|wipe|clean|empty|pour|drain|dry|fold|stack|sort|hang|toss|throw)\b/i;
const normalizePlace = (place = '') =>
  place
    .toLowerCase()
    .replace(/\b(the|a|an)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** A step that only moves something to where it already is. */
export const goesNowhere = ({ action = '', where_now, where_to }) =>
  MOVE_VERBS.test(action.trim()) &&
  !WORK_VERBS.test(action) &&
  normalizePlace(where_now) !== '' &&
  normalizePlace(where_now) === normalizePlace(where_to);

/**
 * @param {object[]} steps - Claude's proposals, most useful first
 * @param {object|null} answers - TypeSafe answers, or null if Jev couldn't be
 *   reached; then only the code rule applies and Claude's order stands.
 * @returns {{kept: object[], dropped: Array<{step: object, reasons: string[]}>}}
 */
export const pickSteps = (steps, answers) => {
  const judged = steps.map((step, index) => {
    const reasons = goesNowhere(step) ? ['goes_nowhere'] : [];
    let kind = null;
    if (answers) {
      for (const [rule, threshold] of Object.entries(DROP_THRESHOLDS)) {
        if ((answers[questionId(index, rule)]?.noul ?? 0) >= threshold) reasons.push(rule);
      }
      kind = answers[questionId(index, 'kind')]?.choice ?? null;
      if (kind === 'cosmetic') reasons.push('cosmetic');
    }
    return { step, kind, reasons };
  });

  const rank = ({ kind }) => (kind ? KIND_ORDER.indexOf(kind) : KIND_ORDER.length);

  return {
    // Array.sort is stable, so Claude's order holds within a kind.
    kept: judged
      .filter((j) => j.reasons.length === 0)
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, MAX_STEPS)
      .map((j) => j.step),
    dropped: judged.filter((j) => j.reasons.length > 0).map(({ step, reasons }) => ({ step, reasons }))
  };
};
