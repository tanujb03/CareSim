// pnpm imports: fails on any import that tools/import-rules.mjs does not allow.
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { parseSync, Visitor } from 'oxc-parser';
import { finish, isCode, lineAt, ROOT, repoFiles } from './files.mjs';
import { CLOSED, MAY_IMPORT, SCOPE } from './import-rules.mjs';

const FOLDERS = Object.keys(MAY_IMPORT);
const folderOf = (file) => FOLDERS.find((f) => file.startsWith(`${f}/`));
const isTest = (file) => /\.test\.[cm]?[jt]sx?$/.test(file);
const packageOf = (name) =>
  name
    .split('/')
    .slice(0, name.startsWith('@') ? 2 : 1)
    .join('/');

/** Every import, re-export, import(), require() and import type in a file: [{ name, start, typeOnly }]. */
export function importsIn(file, text) {
  const { program, errors } = parseSync(file, text);
  if (errors.length) throw new Error(`${file} cannot be read: ${errors[0].message}`);
  const found = [];
  const add = (source, typeOnly) => {
    const fixed = source?.type === 'TemplateLiteral' && source.expressions.length === 0;
    const name = fixed ? source.quasis[0].value.cooked : source?.value;
    found.push({ name: typeof name === 'string' ? name : null, start: source?.start ?? 0, typeOnly });
  };
  const allTypes = (list, key) => list.length > 0 && list.every((s) => s[key] === 'type');
  new Visitor({
    ImportDeclaration: (n) => add(n.source, n.importKind === 'type' || allTypes(n.specifiers, 'importKind')),
    ExportNamedDeclaration: (n) => {
      if (n.source) add(n.source, n.exportKind === 'type' || allTypes(n.specifiers, 'exportKind'));
    },
    ExportAllDeclaration: (n) => add(n.source, n.exportKind === 'type'),
    ImportExpression: (n) => add(n.source, false),
    TSImportType: (n) => add(n.source, true),
    TSExternalModuleReference: (n) => add(n.expression, false),
    CallExpression: (n) => {
      if (n.callee.type === 'Identifier' && n.callee.name === 'require') add(n.arguments[0], false);
    },
  }).visit(program);
  return found;
}

function problemWith(file, { name, typeOnly }) {
  const from = folderOf(file);
  const allowed = MAY_IMPORT[from];
  if (allowed === 'anything') return null;
  if (name === null) return 'an import whose name is worked out while running cannot be checked. Write the name out';
  if (name.startsWith('.') || name.startsWith('/')) {
    const target = posix.join(posix.dirname(file), name);
    if (target.startsWith(`${from}/`)) return null;
    return `${from} may not reach outside its own folder with "${name}". Import a package by its name`;
  }
  if (name.startsWith(SCOPE)) {
    const whole = name.slice(SCOPE.length);
    // One part of a package may be allowed by itself, such as "api/practice".
    if (allowed[whole] === true) return null;
    const to = whole.split('/')[0];
    if (to === from.split('/').at(-1) || allowed[to] === true) return null;
    if (allowed[to] !== 'types') return `${from} may not import ${SCOPE}${to}`;
    return typeOnly ? null : `${from} may import only types from ${SCOPE}${to}. Use "import type"`;
  }
  const closed = CLOSED[from];
  if (!closed || closed.code.includes(packageOf(name))) return null;
  if (isTest(file) && closed.tests.includes(packageOf(name))) return null;
  return `${from} may not import "${name}". Nothing from outside: the same input must always give the same output`;
}

export function importProblems(file, text) {
  if (!folderOf(file)) return [];
  return importsIn(file, text).flatMap((found) => {
    const why = problemWith(file, found);
    return why ? [{ file, line: lineAt(text, found.start), why }] : [];
  });
}

if (import.meta.main ?? process.argv[1]?.endsWith('check-imports.mjs')) {
  const files = repoFiles(...FOLDERS).filter(isCode);
  const problems = files.flatMap((f) => importProblems(f, readFileSync(ROOT + f, 'utf8')));
  finish(problems, `Imports: ${files.length} files follow the table.`);
}
