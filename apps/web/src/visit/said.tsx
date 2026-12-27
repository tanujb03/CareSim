import type { Attempt } from './visit.ts';

/** What was said so far, as plain text. S3-06 builds the page for practising in its place. */
export function Said({ attempt: { turns, language } }: { attempt: Attempt }) {
  return (
    <ol className="grid gap-4 px-4 pt-6 pb-6" lang={language}>
      {turns.map(({ turnId, text, reply }) => (
        <li key={turnId} className="grid gap-2">
          {text && <p className="body">{text}</p>}
          {reply && <p className="spoken">{reply.text}</p>}
        </li>
      ))}
    </ol>
  );
}
