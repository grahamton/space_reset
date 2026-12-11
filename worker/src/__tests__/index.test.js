import { describe, it, expect, vi, beforeEach } from 'vitest';

const { parse, systemOne, RateLimitError, AuthenticationError } = vi.hoisted(() => ({
  parse: vi.fn(),
  systemOne: vi.fn(),
  RateLimitError: class RateLimitError extends Error {},
  AuthenticationError: class AuthenticationError extends Error {}
}));

vi.mock('@anthropic-ai/sdk', () => {
  class Anthropic {
    constructor() {
      this.messages = { parse };
    }
  }
  Anthropic.AuthenticationError = AuthenticationError;
  Anthropic.RateLimitError = RateLimitError;
  Anthropic.BadRequestError = class BadRequestError extends Error {};
  return { default: Anthropic };
});

vi.mock('@typesafe-ai/sdk', () => ({
  TypeSafeClient: class {
    systemOne(request) {
      return systemOne(request);
    }
  }
}));

const { default: worker, MissionQuota } = await import('../index.js');

const quotaObjects = new Map();
const quota = {
  getByName(name) {
    if (!quotaObjects.has(name)) {
      const values = new Map();
      quotaObjects.set(name, new MissionQuota({ storage: { kv: {
        get: (key) => values.get(key),
        put: (key, value) => values.set(key, value)
      } } }, {}));
    }
    return quotaObjects.get(name);
  }
};
const ENV = {
  ANTHROPIC_API_KEY: 'test-key', ALLOWED_ORIGIN: 'https://example.com',
  MISSION_QUOTA: quota, DAILY_MISSION_CAP: '50'
};

const missionsRequest = (body = {}) =>
  new Request('https://worker.dev/api/missions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image: 'AAAA',
      mimeType: 'image/jpeg',
      width: 1000,
      height: 500,
      ...body
    })
  });

const sampleStep = {
  action: 'Wash the knife and put it in the drawer.',
  thing: 'chef knife',
  where_now: 'on the cutting board',
  where_to: 'the drawer',
  minutes: 2,
  box: { x1: 100, y1: 50, x2: 300, y2: 150 }
};

const okResponse = (steps, status = 'ok', note = '') => ({
  stop_reason: 'end_turn',
  parsed_output: { scene: 'A kitchen after dinner.', status, note, steps }
});

/** Jev answers: every step is fine unless overridden by id. */
const jevAnswers = (overrides = {}) => async (request) => ({
  answers: Object.fromEntries(
    Object.entries(request.questions).map(([id, question]) => [
      id,
      overrides[id] ?? (question.type === 'choice' ? { choice: 'put_away' } : { noul: 0.05 })
    ])
  )
});

describe('mission worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    quotaObjects.clear();
    systemOne.mockImplementation(jevAnswers());
  });

  describe('routing', () => {
    it('answers CORS preflight', async () => {
      const res = await worker.fetch(
        new Request('https://worker.dev/api/missions', { method: 'OPTIONS' }),
        ENV
      );

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://example.com');
    });

    it('404s unknown paths', async () => {
      const res = await worker.fetch(new Request('https://worker.dev/nope'), ENV);
      expect(res.status).toBe(404);
    });

    it('405s non-POST on the missions route', async () => {
      const res = await worker.fetch(new Request('https://worker.dev/api/missions'), ENV);
      expect(res.status).toBe(405);
    });
  });

  describe('abuse guards', () => {
    const withOrigin = (origin) => {
      const req = missionsRequest();
      req.headers.set('Origin', origin);
      return req;
    };

    beforeEach(() => {
      parse.mockResolvedValue(okResponse([sampleStep]));
    });

    it('blocks browser calls from a page that is not allowed, before calling Claude', async () => {
      const res = await worker.fetch(withOrigin('https://evil.example'), ENV);

      expect(res.status).toBe(403);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://example.com');
      expect(parse).not.toHaveBeenCalled();
    });

    it('allows its own origin, localhost and listed origins', async () => {
      const env = { ...ENV, ALLOWED_ORIGIN: 'https://a.example, https://b.example' };
      for (const origin of [
        'https://worker.dev',
        'http://localhost:5173',
        'http://127.0.0.1:8787',
        'https://b.example'
      ]) {
        quotaObjects.clear();
        const res = await worker.fetch(withOrigin(origin), env);
        expect(res.status).toBe(200);
        expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      }
    });

    it('allows any origin when ALLOWED_ORIGIN is "*"', async () => {
      const res = await worker.fetch(withOrigin('https://anyone.example'), {
        ...ENV,
        ALLOWED_ORIGIN: '*'
      });
      expect(res.status).toBe(200);
    });

    it('rate-limits per client IP, before calling Claude', async () => {
      const limit = vi.fn().mockResolvedValue({ success: false });
      const req = missionsRequest();
      req.headers.set('CF-Connecting-IP', '203.0.113.7');

      const res = await worker.fetch(req, { ...ENV, MISSIONS_RATE_LIMIT: { limit } });

      expect(res.status).toBe(429);
      expect(limit).toHaveBeenCalledWith({ key: '203.0.113.7' });
      expect(parse).not.toHaveBeenCalled();
    });

    it('goes ahead when under the limit', async () => {
      const limit = vi.fn().mockResolvedValue({ success: true });
      const res = await worker.fetch(missionsRequest(), {
        ...ENV,
        MISSIONS_RATE_LIMIT: { limit }
      });

      expect(res.status).toBe(200);
      expect(parse).toHaveBeenCalledOnce();
    });

    it('admits exactly three analyses per IP in a rolling minute', async () => {
      const statuses = [];
      for (let index = 0; index < 22; index += 1) {
        const request = missionsRequest();
        request.headers.set('CF-Connecting-IP', '203.0.113.7');
        statuses.push((await worker.fetch(request, ENV)).status);
      }
      expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
      expect(statuses.slice(3)).toEqual(Array(19).fill(429));
      expect(parse).toHaveBeenCalledTimes(3);
    });

    it('caps total analyses across IPs for the UTC day', async () => {
      const env = { ...ENV, DAILY_MISSION_CAP: '2' };
      const statuses = [];
      for (const ip of ['203.0.113.7', '203.0.113.8', '203.0.113.9']) {
        const request = missionsRequest();
        request.headers.set('CF-Connecting-IP', ip);
        statuses.push((await worker.fetch(request, env)).status);
      }
      expect(statuses).toEqual([200, 200, 429]);
      expect(parse).toHaveBeenCalledTimes(2);
    });

    it('fails closed when the exact quota is missing or unavailable', async () => {
      const missing = await worker.fetch(missionsRequest(), { ...ENV, MISSION_QUOTA: undefined });
      const broken = await worker.fetch(missionsRequest(), {
        ...ENV,
        MISSION_QUOTA: { getByName() { throw new Error('unavailable'); } }
      });
      expect(missing.status).toBe(503);
      expect(broken.status).toBe(503);
      expect(parse).not.toHaveBeenCalled();
    });
  });

  describe('exact quota object', () => {
    it('uses a sliding minute rather than a fixed clock boundary', () => {
      const instance = quota.getByName('ip:example');
      expect(instance.consumeRecent(0, 3, 60000)).toBe(true);
      expect(instance.consumeRecent(10000, 3, 60000)).toBe(true);
      expect(instance.consumeRecent(20000, 3, 60000)).toBe(true);
      expect(instance.consumeRecent(30000, 3, 60000)).toBe(false);
      expect(instance.consumeRecent(60001, 3, 60000)).toBe(true);
    });

    it('resets the global count only when the UTC day changes', () => {
      const instance = quota.getByName('global');
      expect(instance.consumeDaily('2026-09-22', 2)).toBe(true);
      expect(instance.consumeDaily('2026-09-22', 2)).toBe(true);
      expect(instance.consumeDaily('2026-09-22', 2)).toBe(false);
      expect(instance.consumeDaily('2026-09-23', 2)).toBe(true);
    });
  });

  describe('request validation', () => {
    it('rejects a missing image', async () => {
      const res = await worker.fetch(missionsRequest({ image: '' }), ENV);

      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/no image/i);
      expect(parse).not.toHaveBeenCalled();
    });

    it('rejects an unsupported mime type', async () => {
      const res = await worker.fetch(missionsRequest({ mimeType: 'application/pdf' }), ENV);

      expect(res.status).toBe(400);
      expect(parse).not.toHaveBeenCalled();
    });

    it('rejects an oversized image', async () => {
      const res = await worker.fetch(missionsRequest({ image: 'A'.repeat(8 * 1024 * 1024) }), ENV);

      expect(res.status).toBe(413);
      expect(parse).not.toHaveBeenCalled();
    });
  });

  describe('analysis', () => {
  const WITH_JEV = { ...ENV, TYPESAFE_API_KEY: 'jev-key' };
  const analyze = async (env = WITH_JEV) => (await worker.fetch(missionsRequest(), env)).json();

    it('sends the photo and its size to Claude, with no persona', async () => {
      parse.mockResolvedValue(okResponse([sampleStep]));

      await analyze();

      const params = parse.mock.calls[0][0];
      expect(params.model).toBe('claude-sonnet-5');
      expect(params.system).toBeUndefined();
      const [imageBlock, textBlock] = params.messages[0].content;
      expect(imageBlock.source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'AAAA' });
      expect(textBlock.text).toMatch(/1000 x 500 pixels/);
      expect(params.max_tokens).toBeLessThanOrEqual(8000);
    });

    it('returns steps with ids and boxes as fractions of the photo', async () => {
      parse.mockResolvedValue(okResponse([sampleStep]));

      const body = await analyze();

      expect(body.status).toBe('ok');
      expect(body.filtered).toBe(true);
      expect(body.steps).toHaveLength(1);
      expect(body.steps[0]).toMatchObject({ id: 's1', action: sampleStep.action, minutes: 2 });
      expect(body.steps[0].box.x).toBeCloseTo(0.1);
      expect(body.steps[0].box.y).toBeCloseTo(0.1);
      expect(body.steps[0].box.w).toBeCloseTo(0.2);
      expect(body.steps[0].box.h).toBeCloseTo(0.2);
    });

    it('clamps boxes that stray outside the photo, and silly times', async () => {
      parse.mockResolvedValue(
        okResponse([{ ...sampleStep, minutes: 90, box: { x1: -50, y1: 0, x2: 4000, y2: 500 } }])
      );

      const [step] = (await analyze()).steps;

      expect(step.box).toEqual({ x: 0, y: 0, w: 1, h: 1 });
      expect(step.minutes).toBe(15);
    });

    it('drops the steps Jev flags', async () => {
      parse.mockResolvedValue(
        okResponse([sampleStep, { ...sampleStep, action: 'Put away the dish soap.' }])
      );
      systemOne.mockImplementation(jevAnswers({ s1__not_mess: { noul: 0.9 } }));

      const body = await analyze();

      expect(body.steps.map((s) => s.action)).toEqual([sampleStep.action]);
    });

    it('asks for another photo, not "tidy", when nothing survives the filter', async () => {
      parse.mockResolvedValue(okResponse([sampleStep]));
      systemOne.mockImplementation(jevAnswers({ s0__unsafe: { noul: 0.99 } }));

      const body = await analyze();

      expect(body.status).toBe('retake');
      expect(body.note).toMatch(/closer photo/);
      expect(body.steps).toEqual([]);
    });

    it('still returns steps, marked unfiltered, when Jev fails or has no key', async () => {
      parse.mockResolvedValue(okResponse([sampleStep]));
      systemOne.mockRejectedValue(new Error('down'));

      const failed = await analyze();
      const noKey = await analyze(ENV);

      for (const body of [failed, noKey]) {
        expect(body.status).toBe('ok');
        expect(body.filtered).toBe(false);
        expect(body.steps).toHaveLength(1);
      }
    });

    it.each(['retake', 'tidy'])('passes a %s through without asking Jev', async (status) => {
      parse.mockResolvedValue(okResponse([], status, 'A note.'));

      const body = await analyze();

      expect(body).toEqual({ status, note: 'A note.', steps: [] });
      expect(systemOne).not.toHaveBeenCalled();
    });

    it('rejects a request without the photo size, before calling Claude', async () => {
      const res = await worker.fetch(missionsRequest({ width: undefined }), ENV);

      expect(res.status).toBe(400);
      expect(parse).not.toHaveBeenCalled();
    });
  });

  describe('failure handling', () => {
    it('maps a rate limit to 429', async () => {
      parse.mockRejectedValue(new RateLimitError('slow down'));

      const res = await worker.fetch(missionsRequest(), ENV);
      expect(res.status).toBe(429);
    });

    it('maps a rejected key to 502 without leaking the reason', async () => {
      parse.mockRejectedValue(new AuthenticationError('invalid x-api-key'));

      const res = await worker.fetch(missionsRequest(), ENV);
      const body = await res.json();

      expect(res.status).toBe(502);
      expect(body.error).not.toMatch(/x-api-key/);
    });

    it('maps a refusal to 422', async () => {
      parse.mockResolvedValue({ stop_reason: 'refusal', parsed_output: null });

      const res = await worker.fetch(missionsRequest(), ENV);
      expect(res.status).toBe(422);
    });

    it('502s when the output did not satisfy the schema', async () => {
      parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: null });

      const res = await worker.fetch(missionsRequest(), ENV);
      expect(res.status).toBe(502);
    });

    it('502s as the old "garbled" error when status is ok but missions came back empty', async () => {
      parse.mockResolvedValue(okResponse([], 'ok', 'test'));

      const res = await worker.fetch(missionsRequest(), ENV);
      const body = await res.json();

      expect(res.status).toBe(502);
      expect(body.error).toMatch(/garbled/i);
    });
  });
});
