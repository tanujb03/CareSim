import type { ReactNode } from 'react';
import { HomeShell } from '../../shell/home-shell.tsx';

export default function Layout({ children }: { children: ReactNode }) {
  return <HomeShell>{children}</HomeShell>;
}
