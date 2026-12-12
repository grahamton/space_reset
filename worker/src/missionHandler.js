/**
 * Space Reset worker.
 *
 * Takes a room photo, has Claude propose cleaning steps with a box around each,
 * has Jev (TypeSafe) judge them, and returns the few worth doing. Both API keys
 * stay here; the client never sees one.
 */

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { TypeSafeClient } from '@typesafe-ai/sdk';
import { z } from 'zod';

import { buildPrompt } from '../../shared/prompt.js';
import { buildJudgeRequest, pickSteps } from '../../shared/steps.js';

const MODEL = 'claude-sonnet-5';

// The client shrinks photos to Claude's vision limit (a few hundred KB, 3MB at most)
// before upload, so this is a generous guard including base64's ~33% overhead.
const MAX_IMAGE_BYTES = 7 * 1024 * 1024;

const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const PER_IP_LIMIT = 3;
const PER_IP_WINDOW_MS = 60 * 1000;
const MAX_DIMENSION = 10000;
// Jev usually answers in well under a second; past this, show unfiltered steps.
const JUDGE_TIMEOUT_MS = 4000;

// Field order is generation order: understand the scene, then decide, then list.
const AnalysisSchema = z.object({
  scene: z.string().describe('One sentence: what room this is and what happened here'),
  status: z
    .enum(['ok', 'retake', 'tidy'])
    .describe('"ok": there are steps. "retake": the photo is unusable. "tidy": nothing worth doing.'),
  note: z
    .string()
    .describe('For "retake", why and how to retake it. For "tidy", one kind line. Otherwise empty.'),
  steps: z.array(
    z.object({
      action: z.string().describe('What to do, one short plain sentence'),
      thing: z.string().describe('The item or items'),
      where_now: z.string().describe('Where they are now'),
      where_to: z.string().describe('Where they should end up'),
      minutes: z.number().describe('Realistic minutes, usually 1 to 5'),
      box: z
        .object({
          x1: z.number().int(),
          y1: z.number().int(),
          x2: z.number().int(),
          y2: z.number().int()
        })
        .describe('Tight box around the thing, in pixels of the photo')
    })
  )
});

const corsHeaders = (origin) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
});

const json = (body, { status = 200, origin = '*' } = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) }
  });

/**
 * Map an SDK failure to something the UI can show a person.
 *
 * Anything the user can act on gets its own message; everything else collapses
 * to a generic failure so we never surface internals to the client.
 */
const errorResponse = (error, origin) => {
  if (error instanceof Anthropic.AuthenticationError) {
    console.error('Anthropic auth failed — check the ANTHROPIC_API_KEY secret');
    return json(
      { error: 'Server is misconfigured. The API key was rejected.' },
      { status: 502, origin }
    );
  }
  if (error instanceof Anthropic.RateLimitError) {
    return json(
      { error: 'Too many requests right now. Give it a minute.' },
      { status: 429, origin }
    );
  }
  if (error instanceof Anthropic.BadRequestError) {
    console.error('Bad request to Anthropic:', error.message);
    return json(
      { error: "That photo couldn't be analyzed. Try another one." },
      { status: 400, origin }
    );
  }

  console.error('Analysis failed:', error);
  return json({ error: 'Analysis failed. Try again?' }, { status: 502, origin });
};

/**
 * Ask Jev about every step at once. The filter is a quality pass on top of an
 * already-safe prompt, so if Jev is missing or down the person still gets steps.
 */
const judgeSteps = async (analysis, env) => {
  if (!env.TYPESAFE_API_KEY) {
    console.warn('TYPESAFE_API_KEY is not set; steps are unfiltered');
    return null;
  }
  try {
    const client = new TypeSafeClient({
      apiKey: env.TYPESAFE_API_KEY,
      timeout: JUDGE_TIMEOUT_MS,
      retry: { maxRetries: 0 },
      // Workers' fetch throws "Illegal invocation" when called as a method.
      fetch: (...args) => fetch(...args)
    });
    const { answers } = await client.systemOne(buildJudgeRequest(analysis));
    return answers;
  } catch (error) {
    console.error('Jev check failed; steps are unfiltered:', error.message);
    return null;
  }
};

const clamp = (value) => Math.min(Math.max(value, 0), 1);

/** Pixel corners to fractions of the photo, so the client can draw at any size. */
const toFractions = ({ x1, y1, x2, y2 }, width, height) => {
  const left = clamp(Math.min(x1, x2) / width);
  const top = clamp(Math.min(y1, y2) / height);
  return {
    x: left,
    y: top,
    w: clamp(Math.max(x1, x2) / width) - left,
    h: clamp(Math.max(y1, y2) / height) - top
  };
};

const isDimension = (value) => Number.isInteger(value) && value > 0 && value <= MAX_DIMENSION;

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * Pages that may call the API from a browser: the app's own origin, local dev,
 * and anything listed in ALLOWED_ORIGIN (comma-separated, or "*" for any).
 * A missing Origin header means a non-browser client; the rate limit covers those.
 */
const isAllowedOrigin = (requestOrigin, selfOrigin, allowed) =>
  !requestOrigin ||
  requestOrigin === selfOrigin ||
  LOCAL_ORIGIN.test(requestOrigin) ||
  allowed.includes('*') ||
  allowed.includes(requestOrigin);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowed = (env.ALLOWED_ORIGIN || '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    const requestOrigin = request.headers.get('Origin');
    const originOk = isAllowedOrigin(requestOrigin, url.origin, allowed);
    // Echo an allowed caller; otherwise name an origin that is allowed, so a
    // foreign page's browser refuses to hand it the response.
    const origin = requestOrigin && originOk ? requestOrigin : allowed[0] || url.origin;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname !== '/api/missions') {
      return json({ error: 'Not found' }, { status: 404, origin });
    }
    if (request.method !== 'POST') {
      return json({ error: 'Method not allowed' }, { status: 405, origin });
    }
    if (!originOk) {
      return json({ error: 'This API only serves the Space Reset app.' }, { status: 403, origin });
    }

    // The approximate edge guard is a fast first pass. The Durable Object
    // checks below enforce the exact admission limits before the paid call.
    if (env.MISSIONS_RATE_LIMIT) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { success } = await env.MISSIONS_RATE_LIMIT.limit({ key: ip });
      if (!success) {
        return json(
          { error: "That's a few photos in a row. Give it a minute, then try again." },
          { status: 429, origin }
        );
      }
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Expected a JSON body.' }, { status: 400, origin });
    }

    const { image, mimeType, width, height } = body ?? {};

    if (typeof image !== 'string' || image.length === 0) {
      return json({ error: 'No image provided.' }, { status: 400, origin });
    }
    if (image.length > MAX_IMAGE_BYTES) {
      return json(
        { error: 'That photo is too large. Keep it under 5MB.' },
        { status: 413, origin }
      );
    }
    if (!ACCEPTED_MIME_TYPES.includes(mimeType)) {
      return json({ error: 'Unsupported image format.' }, { status: 400, origin });
    }
    if (!isDimension(width) || !isDimension(height)) {
      return json({ error: 'Missing the photo size.' }, { status: 400, origin });
    }

    // The edge rate limit is approximate. A separate object per IP makes the
    // rolling 60-second limit exact; the global object caps total billed calls
    // for the UTC day. Failure to reach either object stops the paid call.
    const dailyCap = Number(env.DAILY_MISSION_CAP);
    if (!env.MISSION_QUOTA || !Number.isInteger(dailyCap) || dailyCap < 1) {
      console.error('Mission quota binding or daily cap is missing');
      return json({ error: 'Analysis is unavailable right now. Try again later.' }, { status: 503, origin });
    }
    try {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
      const ipKey = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const perIp = env.MISSION_QUOTA.getByName(`ip:${ipKey}`);
      if (!(await perIp.consumeRecent(Date.now(), PER_IP_LIMIT, PER_IP_WINDOW_MS))) {
        return json(
          { error: "That's a few photos in a row. Give it a minute, then try again." },
          { status: 429, origin }
        );
      }
      const global = env.MISSION_QUOTA.getByName('global');
      if (!(await global.consumeDaily(new Date().toISOString().slice(0, 10), dailyCap))) {
        return json(
          { error: 'The daily analysis limit has been reached. Try again tomorrow.' },
          { status: 429, origin }
        );
      }
    } catch (error) {
      console.error('Mission quota check failed:', error);
      return json({ error: 'Analysis is unavailable right now. Try again later.' }, { status: 503, origin });
    }

    try {
      const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

      const response = await client.messages.parse({
        model: MODEL,
        // Eight steps are well under 2k tokens; the rest is headroom for thinking.
        max_tokens: 8000,
        output_config: { effort: 'medium', format: zodOutputFormat(AnalysisSchema) },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mimeType, data: image } },
              { type: 'text', text: buildPrompt({ width, height }) }
            ]
          }
        ]
      });

      if (response.stop_reason === 'refusal') {
        return json(
          { error: "That photo couldn't be analyzed. Try another one." },
          { status: 422, origin }
        );
      }

      const analysis = response.parsed_output;
      // parsed_output is null when the model's output didn't satisfy the schema.
      if (!analysis || (analysis.status === 'ok' && analysis.steps.length === 0)) {
        console.error('Unusable output; stop_reason:', response.stop_reason);
        return json({ error: 'Analysis came back garbled. Try again?' }, { status: 502, origin });
      }

      if (analysis.status !== 'ok') {
        return json({ status: analysis.status, note: analysis.note, steps: [] }, { origin });
      }

      const answers = await judgeSteps(analysis, env);
      const { kept, dropped } = pickSteps(analysis.steps, answers);
      if (dropped.length > 0) {
        console.log('Dropped steps:', dropped.map((d) => d.reasons.join('+')).join(', '));
      }

      const steps = kept.map((step, index) => ({
        id: `s${index + 1}`,
        action: step.action,
        thing: step.thing,
        where_to: step.where_to,
        minutes: Math.min(Math.max(Math.round(step.minutes), 1), 15),
        box: toFractions(step.box, width, height)
      }));

      return json(
        {
          // Nothing surviving the filter says the proposals were poor, not that
          // the room is tidy, so ask for another photo.
          status: steps.length > 0 ? 'ok' : 'retake',
          note: steps.length > 0 ? '' : "Couldn't find a good step in that one. Try a closer photo.",
          steps,
          filtered: answers !== null
        },
        { origin }
      );
    } catch (error) {
      return errorResponse(error, origin);
    }
  }
};
