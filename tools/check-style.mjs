// The second half of pnpm lint: rules Biome does not have.
// 1. Everywhere: no @ts-ignore or @ts-expect-error without a reason beside it.
// 2. In apps/web and packages/ui: no raw colours, pixel sizes or times. They come from the design tokens.
// 3. In packages/engine/src, except tests: no clock, chance, network or other way out (design, sections 4.1 and 7.3).
import { readFileSync } from 'node:fs';
import { parseSync, Visitor } from 'oxc-parser';
import { finish, isCode, lineAt, ROOT, repoFiles } from './files.mjs';

const STYLED = /^(apps\/web|packages\/ui)\//;
const TOKENS = /^packages\/ui\/(.+\/)?tokens\.(css|ts)$/;
const TEST = /\.test\.[cm]?[jt]sx?$/;

const PURE = /^packages\/engine\/src\//;
// Built into the language or the platform, so the import check cannot see them.
const OUTSIDE = new Set([
  ...['performance', 'crypto', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'navigator'],
  ...['setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'requestAnimationFrame'],
  ...['Temporal', 'AbortSignal', 'Worker', 'MessageChannel', 'BroadcastChannel'],
  ...['process', 'globalThis', 'global', 'window', 'self', 'eval', 'Function', 'require'],
]);

// Reached through any value: "constructor" can build a function from text; the rest use the computer's own time zone.
const INWARD =
  /^(constructor|getTimezoneOffset|toLocale\w*String|(to)(Date|Time)String|[gs]et(FullYear|Month|Date|Day|Hours|Minutes|Seconds|Milliseconds))$/;

const NAMED =
  'white|black|red|green|blue|yellow|orange|purple|pink|brown|gr[ae]y|gold|silver|navy|teal|maroon|beige|ivory';
const RAW = [
  [/(?<!url\(["']?)#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/i, 'a raw colour'],
  [/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]/i, 'a raw colour'],
  [/(?<![\w.])(?:\d*[1-9]\d*(?:\.\d+)?|\d*\.\d*[1-9]\d*)px\b/i, 'a raw pixel size'],
  [/(?<![\w.])(?:\d*[1-9]\d*(?:\.\d+)?|\d*\.\d*[1-9]\d*)m?s\b/, 'a hand-typed time'],
];
const COLOUR_NAME = new RegExp(`(?<![\\w-])(?:${NAMED})(?![\\w-])`, 'i');
const COLOUR_KEY = /colou?r$|^(background|fill|stroke|border|outline|boxShadow|box-shadow)/i;
const SIZE_KEY =
  /^(width|height|(min|max)(Width|Height)|(margin|padding|inset|border|gap|rowGap|columnGap|top|right|bottom|left|fontSize|letterSpacing|outline)(\w*(Top|Right|Bottom|Left|Inline|Block|Start|End|Width|Radius|Offset))?)$/;
const TIME_KEY = /^(duration|delay|repeatDelay|staggerChildren|delayChildren|(transition|animation)(Duration|Delay))$/;
const TIMER = /^(setTimeout|setInterval)$/;

const rawIn = (text) => RAW.filter(([re]) => re.test(text)).map(([, what]) => what);

function numberIn(node) {
  if (node?.type === 'UnaryExpression') return numberIn(node.argument);
  return node?.type === 'Literal' && typeof node.value === 'number' && node.value !== 0;
}

/** Names of things, not uses of them: x.fetch, { fetch: 1 }, and types. */
const LABELS = ['Property', 'MethodDefinition', 'PropertyDefinition', 'TSPropertySignature', 'TSMethodSignature'];

function impureUses(program) {
  const found = [];
  const fine = new Set();
  const label = (n) => {
    if (!n.computed && !n.shorthand) fine.add(n.key.start);
  };
  // Parents are visited before what is inside them, so "fine" is filled in time.
  new Visitor({
    ...Object.fromEntries(LABELS.map((type) => [type, label])),
    TSTypeReference: (n) => fine.add(n.typeName.start),
    NewExpression: (n) => {
      const given = n.arguments.length > 0 && n.arguments[0].type !== 'SpreadElement';
      if (n.callee.name === 'Date' && given) fine.add(n.callee.start);
    },
    MemberExpression: (n) => {
      if (!n.computed) fine.add(n.property.start);
      const name = n.computed ? n.property.value : n.property.name;
      if (INWARD.test(name)) found.push({ start: n.start, what: `"${name}" in the engine, which must stay pure` });
      if (n.object.name === 'Intl' && name === 'Segmenter') fine.add(n.object.start);
      if (n.object.name === 'Math' && typeof name === 'string' && name !== 'random') fine.add(n.object.start);
      if (n.object.name === 'Date' && (name === 'UTC' || name === 'parse')) fine.add(n.object.start);
    },
    Identifier: (n) => {
      if (fine.has(n.start)) return;
      if (n.name === 'Date') found.push({ start: n.start, what: 'the clock in the engine. Pass the time in' });
      else if (n.name === 'Intl') found.push({ start: n.start, what: 'the clock or the place in the engine' });
      else if (n.name === 'Math') found.push({ start: n.start, what: 'chance in the engine. Pass the number in' });
      else if (OUTSIDE.has(n.name))
        found.push({ start: n.start, what: `"${n.name}" in the engine, which must stay pure. Pass in what it needs` });
    },
  }).visit(program);
  return found;
}

function codeProblems(file, text) {
  const { program, comments, errors } = parseSync(file, text);
  if (errors.length) return [{ start: 0, what: `code that cannot be read (${errors[0].message})` }];
  const found = [];
  for (const c of comments) {
    const m = c.value.match(/^[\s*/]*@ts-(ignore|expect-error|nocheck)\b(.*)/s);
    if (m && !/\p{L}{3,}/u.test(m[2])) found.push({ start: c.start, what: `@ts-${m[1]} without a reason beside it` });
  }
  if (PURE.test(file) && !TEST.test(file)) found.push(...impureUses(program));
  if (!STYLED.test(file) || TOKENS.test(file) || TEST.test(file)) return found;

  const skipped = new Set(); // Texts that are addresses, not looks.
  const skip = (node) => node && skipped.add(node.start);
  let styleDepth = 0;
  const isStyle = (n) => n.name?.name === 'style';
  const check = (node, value) => {
    if (skipped.has(node.start) || typeof value !== 'string') return;
    for (const what of rawIn(value)) found.push({ start: node.start, what });
  };
  new Visitor({
    ImportDeclaration: (n) => skip(n.source),
    ExportNamedDeclaration: (n) => skip(n.source),
    ExportAllDeclaration: (n) => skip(n.source),
    JSXAttribute: (n) => {
      if (/^(href|id|htmlFor|src)$/.test(n.name?.name)) skip(n.value);
      if (isStyle(n)) styleDepth++;
    },
    'JSXAttribute:exit': (n) => {
      if (isStyle(n)) styleDepth--;
    },
    Literal: (n) => check(n, n.value),
    TemplateElement: (n) => check(n, n.value.cooked),
    Property: (n) => {
      const key = n.key.name ?? n.key.value;
      if (typeof key !== 'string') return;
      if (TIME_KEY.test(key) && numberIn(n.value)) found.push({ start: n.start, what: 'a hand-typed time' });
      if (styleDepth && SIZE_KEY.test(key) && numberIn(n.value))
        found.push({ start: n.start, what: 'a raw pixel size' });
      if (COLOUR_KEY.test(key) && typeof n.value.value === 'string' && COLOUR_NAME.test(n.value.value))
        found.push({ start: n.start, what: 'a raw colour' });
    },
    CallExpression: (n) => {
      const name = n.callee.name ?? n.callee.property?.name;
      if (TIMER.test(name) && numberIn(n.arguments[1])) found.push({ start: n.start, what: 'a hand-typed time' });
    },
  }).visit(program);
  return found;
}

function cssProblems(file, text) {
  if (!STYLED.test(file) || TOKENS.test(file)) return [];
  const found = [];
  const blank = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  // Only "name: value" pairs. Selectors and @media conditions are not looks.
  for (const m of blank.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)) {
    for (const what of rawIn(m[2])) found.push({ start: m.index, what });
    if (COLOUR_KEY.test(m[1]) && COLOUR_NAME.test(m[2])) found.push({ start: m.index, what: 'a raw colour' });
  }
  return found;
}

export function styleProblems(file, text) {
  const found = isCode(file) ? codeProblems(file, text) : cssProblems(file, text);
  return found.map(({ start, what }) => ({
    file,
    line: lineAt(text, start),
    why: what.startsWith('a raw') || what.startsWith('a hand') ? `${what}. Use a design token` : what,
  }));
}

if (process.argv[1]?.endsWith('check-style.mjs')) {
  const files = repoFiles('apps', 'packages', 'evals', 'tests').filter((f) => isCode(f) || f.endsWith('.css'));
  finish(
    files.flatMap((f) => styleProblems(f, readFileSync(ROOT + f, 'utf8'))),
    `Style rules: ${files.length} files follow them.`,
  );
}
