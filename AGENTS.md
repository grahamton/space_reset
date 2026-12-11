# AGENTS.md — Coding guidelines for Space Reset

## Project overview

**Space Reset** is an ADHD-friendly, mobile-first web app: take a photo of a room, get one cleaning step at a time, circled in the photo. React + Vite + Tailwind on the front; a Cloudflare Worker calling the Claude API, then Jev (TypeSafe), on the back.

The worker exists so the browser never holds an API key. Any change that moves a model call into client code is wrong.

Keep the core small. There are deliberately no personas, pickers, streaks or history.

## Commands

```bash
npm run dev          # Vite dev server (http://localhost:5173)
npm run build        # Production build to dist/
npm run lint
npm test             # Vitest, single run
npm run step-check   # the Jev filter on labelled cases (real calls)

cd worker && npm run dev      # wrangler dev on :8787
npm run deploy       # builds dist/ and deploys the worker, which serves app + API
```

Deploying and `wrangler secret put` change the live app and bill the user's keys: only run them when the user asks.

## Where things belong

- **What Claude is asked** → `shared/prompt.js`. Keep it short; filter bad output in `steps.js` rather than adding prompt rules.
- **What gets shown** → `shared/steps.js`: Jev questions, thresholds, ordering, the cap.
- **Response shape** → the zod schema in `worker/src/missionHandler.js`.
- **Session flow** → `src/useSession.js`.
- **`localStorage`** → `src/modules/storageModule.js` only.

`shared/` must stay browser- and worker-safe: no DOM, no Node built-ins.

## The model calls

- Claude: `claude-sonnet-5` at `medium` effort, no system prompt, structured output via `zodOutputFormat`. Check `stop_reason === 'refusal'` and a null `parsed_output`.
- Claude returns pixel boxes for the exact image sent, so the client sends its width and height. The worker returns boxes as fractions.
- Jev: one `systemOne` request for all steps. If it fails, steps are returned unfiltered with `filtered: false`.
- The app is public. Keep paid routes behind the origin check, the edge rate limit and the `MISSION_QUOTA` Durable Object, which must fail closed.
- Never forward a raw SDK error to the client.

## Code style

- ES modules, plain JavaScript. Prettier: single quotes, 100 columns, 2-space indent.
- Tailwind only. Plain black and white: the photo is the interface.

## Testing

Vitest + jsdom + Testing Library. Covered: the app flow, the step filter and the worker contract. Worker tests mock both SDKs.

## Checklist

- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run step-check` if the filter changed
- [ ] No API key or secret in client code, and none committed
- [ ] Test photos stay in `eval-photos/` (gitignored). Never commit them.
