// Takes from scenario 1 what the landing page needs to play the scene by itself (SDD 12.6), and nothing else of it: no
// words that give a secret away, no sentence that explains one to a trainer.
// Run it when content/scenarios/bath.json has changed: node apps/web/landing-scene.mjs. A test compares the two.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format } from 'node:util';

const HERE = import.meta.dirname;
const OUT = join(HERE, 'src/landing/scene.gen.ts');

const each = (all, take) => Object.fromEntries(Object.entries(all).map(([id, one]) => [id, take(one)]));

export function sceneOf({ stages, vars, facts, events, rules, endings, text }) {
  return {
    stages: stages.map(({ id, cue }) => ({ id, cue })),
    vars,
    facts: facts.map(({ id, visibility }) => ({ id, visibility })),
    events,
    rules,
    endings: endings.map(({ id, kind, main }) => ({ id, kind, main })),
    text: each(text, (words) => ({
      stages: each(words.stages, ({ cue, fallback }) => ({ cue, fallback })),
      said: Object.fromEntries(Object.entries(words.facts).flatMap(([id, { said }]) => (said ? [[id, said]] : []))),
      endings: each(words.endings, ({ line }) => line),
    })),
  };
}

export const read = () =>
  sceneOf(JSON.parse(readFileSync(join(HERE, '../../content/scenarios/bath.json'), 'utf8')).content);

if (process.argv[1] === import.meta.filename)
  writeFileSync(
    OUT,
    format(
      "// Made by apps/web/landing-scene.mjs from scenario 1. Do not edit.\nimport type { LandingScene } from './scene.ts';\n\nexport const SCENE: LandingScene = %s;\n",
      JSON.stringify(read()),
    ),
  );
