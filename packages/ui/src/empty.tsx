import { Button, type ButtonProps } from './button.tsx';

export interface EmptyProps {
  /** Stool: no visits yet. Book: no history. Radio: lost connection or no such page. None on working screens. */
  object?: 'stool' | 'book' | 'radio';
  title: string;
  /** What will appear here. */
  children: string;
  /** The way to start. */
  action?: ButtonProps;
}

/** A place with nothing in it yet. */
export function Empty({ object, title, children, action }: EmptyProps) {
  return (
    <div className="empty">
      {object && <span className={`clay empty-${object}`} />}
      <h3 className="heading">{title}</h3>
      <p className={object ? 'body' : 'work'}>{children}</p>
      {action && <Button {...action} />}
    </div>
  );
}
