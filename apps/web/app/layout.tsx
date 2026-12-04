import type { ReactNode } from 'react';
import './globals.css';
import { ShellPreferences } from './_components/theme.tsx';

export const metadata = { title: 'Asserta Projects' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        <ShellPreferences>{children}</ShellPreferences>
      </body>
    </html>
  );
}
