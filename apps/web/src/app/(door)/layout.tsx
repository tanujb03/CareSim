import type { ReactNode } from 'react';
import { DoorShell } from '../../shell/door-shell.tsx';

export default function Layout({ children }: { children: ReactNode }) {
  return <DoorShell>{children}</DoorShell>;
}
