'use client';

/** From here on the words are set a size smaller, so that they stay above the strip of paper. */
const LONG = 40;

/**
 * A visit in a home that has no room and no figures yet (S5-08): the wall of the page, the light of the five steps, and
 * what the body does in the scenario's own words. Never Mr. Joshi's room: that would be the wrong person.
 */
export function PlainWall({ warmth, words, lang }: { warmth: number; words?: string; lang?: string | undefined }) {
  return (
    <div
      className="wall"
      style={{
        position: 'absolute',
        inset: 0,
        // Very large text can be scrolled. It is never cut off.
        overflow: 'hidden auto',
        display: 'grid',
        placeItems: 'center',
        // The strip of paper lies over the lowest part.
        padding: 'var(--space-18) var(--space-4) 25%',
      }}
    >
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(115deg, var(--marigold), transparent 70%)',
          opacity: 0.04 + 0.26 * warmth,
          transition: 'opacity var(--time-mood)',
        }}
      />
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          background: 'var(--dado)',
          opacity: 0.22 * (1 - warmth),
          transition: 'opacity var(--time-mood)',
        }}
      />
      {words && (
        <p
          lang={lang}
          style={{
            position: 'relative',
            maxWidth: '24ch',
            textAlign: 'center',
            overflowWrap: 'anywhere',
            font: words.length > LONG ? 'var(--text-heading)' : 'var(--text-title)',
          }}
        >
          {words}
        </p>
      )}
    </div>
  );
}
