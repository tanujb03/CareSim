import { readdirSync, readFileSync } from 'node:fs';
import { parseSync, Visitor } from 'oxc-parser';
import { expect, test } from 'vitest';

/** Attributes a person sees or hears. */
const SPOKEN = /^(aria-(label|description|placeholder|roledescription|valuetext)|title|placeholder|alt|label|altText)$/;
const hasWord = (text: unknown) => typeof text === 'string' && /\p{L}{2,}/u.test(text);

/** Words typed inside a component: between its tags, or in an attribute that is read aloud. */
function typedWords(file: string, code: string): string[] {
  const { program, errors } = parseSync(file, code);
  if (errors.length) throw new Error(`${file} cannot be read`);
  const found: string[] = [];
  // Follows only what ends up on the screen: both sides of a choice, not its question.
  // biome-ignore lint/suspicious/noExplicitAny: a syntax tree, whose nodes have no common type
  const look = (node: any): void => {
    if (!node) return;
    if (node.type === 'JSXExpressionContainer') look(node.expression);
    else if (node.type === 'Literal' && hasWord(node.value)) found.push(node.value);
    else if (node.type === 'TemplateLiteral') {
      for (const part of node.quasis) if (hasWord(part.value.cooked)) found.push(part.value.cooked);
    } else if (node.type === 'ConditionalExpression') {
      look(node.consequent);
      look(node.alternate);
    } else if (node.type === 'LogicalExpression') {
      look(node.left);
      look(node.right);
    } else if (node.type === 'BinaryExpression' && node.operator === '+') {
      look(node.left);
      look(node.right);
    }
  };
  const children = (list: { type: string; value?: unknown }[]) => {
    for (const child of list) {
      if (child.type === 'JSXText' && hasWord(child.value)) found.push(String(child.value).trim());
      else look(child);
    }
  };
  new Visitor({
    JSXElement: (n) => children(n.children),
    JSXFragment: (n) => children(n.children),
    JSXAttribute: (n) => {
      if (n.name.type === 'JSXIdentifier' && SPOKEN.test(n.name.name)) look(n.value);
    },
  }).visit(program);
  return found;
}

test.each([
  ['<p>Go in</p>', ['Go in']],
  ['<p>{"Go in"}</p>', ['Go in']],
  ['<p>{open ? "Go in" : say("a.b")}</p>', ['Go in']],
  ['<p>{open && `Turn`}</p>', ['Turn']],
  ['<button aria-label="Close" />', ['Close']],
  ['<Button label={"Send" + x} />', ['Send']],
  ['<><b>•</b>{say("talk.hold")} {kind === "final" && <i className="clay" />}</>', []],
])('finds the words typed in %s', (code, words) => {
  expect(typedWords('a.tsx', `const a = ${code};`)).toEqual(words);
});

test('no component has words typed inside it', () => {
  const root = new URL('../../../', import.meta.url);
  const files = ['packages/ui/src/', 'apps/web/src/'].flatMap((folder) =>
    readdirSync(new URL(folder, root), { recursive: true, encoding: 'utf8' }).map(
      (f) => folder + f.replaceAll('\\', '/'),
    ),
  );
  // The page of components shows made-up examples, and is never in production.
  const components = files.filter((f) => f.endsWith('.tsx') && !/\.test\.tsx$|\/testing\.tsx$|\/app\/dev\//.test(f));
  expect(components.length).toBeGreaterThan(20);
  const typed = components.flatMap((f) =>
    typedWords(f, readFileSync(new URL(f, root), 'utf8')).map((words) => `${f}: ${words}`),
  );
  expect(typed).toEqual([]);
});
