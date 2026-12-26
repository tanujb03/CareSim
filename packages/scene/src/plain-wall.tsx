'use client';

/**
 * A visit in a home that has no room and no figures yet (S5-08): the wall of the page, the light of the five steps, and
 * what the body does in the scenario's own words. Never Mr. Joshi's room: that would be the wrong person.
 */
export function PlainWall({ warmth, words }: { warmth: number; words: string }) {
  return (
    <div
      className="wall"
      data-room="wall"
      data-warmth={warmth}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', display: 'grid', placeItems: 'center' }}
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
      <p
        style={{
          position: 'relative',
          maxWidth: '24ch',
          padding: 'var(--space-6)',
          textAlign: 'center',
          font: 'var(--text-title)',
        }}
      >
        {words}
      </p>
    </div>
  );
}
