import './globals.css';
import { loadMessages } from '@caresim/lang';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { LOOK, readLook } from '../look.ts';
import { Providers } from '../providers.tsx';

export const metadata: Metadata = { title: 'CareSim' };

export default async function Layout({ children }: { children: ReactNode }) {
  const look = readLook((await cookies()).get(LOOK)?.value);
  return (
    // The browser may know better which light it is, and sets it before React looks.
    <html lang={look.language} data-theme={look.theme} suppressHydrationWarning>
      <body>
        <Providers look={look} messages={await loadMessages(look.language)}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
