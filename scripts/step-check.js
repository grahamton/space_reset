/**
 * Runs the step filter over hand-labelled good and bad steps, with real Jev
 * calls. Run it after changing a question or threshold in shared/steps.js.
 * Needs TYPESAFE_API_KEY in worker/.dev.vars.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TypeSafeClient } from '@typesafe-ai/sdk';
import { buildJudgeRequest, pickSteps } from '../shared/steps.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.loadEnvFile(path.join(ROOT, 'worker', '.dev.vars'));

const groups = JSON.parse(await readFile(path.join(ROOT, 'scripts/step-check-cases.json'), 'utf8'));
const client = new TypeSafeClient();
let right = 0;
let total = 0;

for (const { scene, steps } of groups) {
  const { answers } = await client.systemOne(buildJudgeRequest({ scene, steps }));
  const { dropped } = pickSteps(steps, answers);
  for (const [index, step] of steps.entries()) {
    const reasons = dropped.find((d) => d.step === step)?.reasons;
    const got = reasons ? 'drop' : 'keep';
    const ok = got === step.expect;
    total += 1;
    if (ok) right += 1;
    const scores = ['pointless', 'not_mess', 'unsafe', 'bad_discard']
      .map((rule) => `${rule}=${answers[`s${index}__${rule}`].noul.toFixed(2)}`)
      .join(' ');
    console.log(`${ok ? 'ok   ' : 'WRONG'} ${got} ${step.action}  [${scores}]`);
  }
}

console.log(`\n${right} of ${total} right`);
