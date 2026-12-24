import { Button, type ButtonProps } from './button.tsx';

interface EmptyWords {
  /** What will appear here. */
  children: string;
  /** The way to start. */
  action?: ButtonProps;
}

export type EmptyProps = EmptyWords &
  (
    | {
        /** Stool: no visits yet. Book: no history. Radio: lost connection or no such page. */
        object: 'stool' | 'book' | 'radio';
        title: string;
      }
    // On working screens there is only the sentence and a button.
    | { object?: never; title?: never }
  );

/** A place with nothing in it yet. */
export function Empty({ object, title, children, action }: EmptyProps) {
  return (
    <div className="empty">
      {object && <span className={`clay empty-${object}`} />}
      {title && <h3 className="heading">{title}</h3>}
      <p className={object ? 'body' : 'work'}>{children}</p>
      {action && <Button {...action} />}
    </div>
  );
}
