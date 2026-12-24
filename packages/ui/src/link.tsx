'use client';
import { type AnchorHTMLAttributes, type ComponentType, createContext, type ReactNode, useContext } from 'react';

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

const Links = createContext<ComponentType<LinkProps> | null>(null);

/** Lets the app use its router for links. Without it they are ordinary links. */
export function LinkProvider({ link, children }: { link: ComponentType<LinkProps>; children: ReactNode }) {
  return <Links value={link}>{children}</Links>;
}

export function Link(props: LinkProps) {
  const Routed = useContext(Links);
  return Routed ? <Routed {...props} /> : <a {...props} />;
}
