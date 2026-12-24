import { createElement, type JSX } from 'react';

type Shape = [tag: string, attributes: Record<string, string>];

/** An icon always stands beside a word, so it says nothing itself. Icon-only buttons have a spoken name. */
export function icon(shapes: Shape[]): () => JSX.Element {
  return () => (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      {shapes.map(([tag, attributes], i) => createElement(tag, { ...attributes, key: i }))}
    </svg>
  );
}
