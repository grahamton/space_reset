# Space Reset

Take a photo of the mess. Get one thing to do, circled in your own photo.

## How it works

1. Take a photo of the room.
2. The photo goes to a Cloudflare Worker. Claude proposes up to eight steps, each with a box around the thing.
3. Jev (TypeSafe's System One model) judges every step, and code drops the bad ones and orders the rest: hazards, then food and trash, then dishes, then putting things away. At most five are shown.
4. You see one step at a time with its thing circled. **Done** or **Skip**, with an optional timer.
5. At the end, take an after photo and compare.

No accounts, settings or history. The clean in progress is kept in `localStorage` so a reload doesn't lose it. The after photo never leaves the device.

## Architecture

```
src/                 React app (Vite + Tailwind)
  App.jsx            The screens
  useSession.js      idle -> analyzing -> active -> complete
  components/        MarkedPhoto, StepPanel, PhotoInput, Finished
  modules/           imageModule, visionModule (transport), storageModule, chime
shared/
  prompt.js          The one instruction sent to Claude
  steps.js           Jev questions, thresholds and the filtering rules
worker/              Cloudflare Worker: holds both keys, calls Claude then Jev
scripts/
  step-check.js      Runs the filter on hand-labelled good and bad steps
```

The worker exists so the browser never holds an API key.

## Getting started

```bash
# 1. Worker
cd worker
npm install
cp .dev.vars.example .dev.vars   # add ANTHROPIC_API_KEY and TYPESAFE_API_KEY
npm run dev                      # http://localhost:8787

# 2. App (another terminal, repo root)
npm install
npm run dev                      # http://localhost:5173, proxies /api to the worker
```

Without `TYPESAFE_API_KEY` the app still works; the steps just aren't filtered.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production build to `dist/` |
| `npm run lint` | ESLint |
| `npm test` | Vitest, single run |
| `npm run step-check` | Run the step filter on the labelled cases (real Jev calls) |

## Deploying

The worker serves the built app and the API from one origin.

```bash
npx wrangler login     # once, from worker/
npm run deploy         # from the repo root
```

Secrets, from `worker/`:

```bash
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put TYPESAFE_API_KEY
```

**The API changed.** `/api/missions` now takes `{ image, mimeType, width, height }` and returns `{ status, note, steps }`. Any other page that calls it (Rainbowfetch is in `ALLOWED_ORIGIN`) has to be updated or removed before deploying.

### Guards

The app is public and every photo is billed to your keys.

| Guard | Where | What it does |
|---|---|---|
| Spend cap | Anthropic Console | The only hard cap. |
| Edge rate limit | `[[ratelimits]]` in `worker/wrangler.toml` | Approximate, 3 per IP per minute. |
| Exact per-IP limit | `MISSION_QUOTA` Durable Object | 3 per IP per rolling minute. Fails closed. |
| Daily cap | `DAILY_MISSION_CAP` | 50 analyses per UTC day. |
| Origin check | `ALLOWED_ORIGIN` | Stops other websites' pages. Not authentication. |

## The filter

`shared/steps.js` asks Jev four yes/no questions about each step (pointless, not actually mess, unsafe, throws away something worth keeping) and what kind of job it is. Code also drops "move it" steps whose destination is where the thing already is. Thresholds are starting values.

`npm run step-check` runs it on `scripts/step-check-cases.json`: good and bad steps seen while testing. Run it after changing a question or threshold, and add a case when you see a bad step get through.

Jev only reads text. It can't tell whether a circle is on the right thing or whether a step matches the photo.

## Model

`claude-sonnet-5` at `medium` effort, set at the top of `worker/src/missionHandler.js`.
