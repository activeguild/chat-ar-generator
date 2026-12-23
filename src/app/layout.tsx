import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { APP_NAME } from '../lib/chat/tabTitle';
import './globals.scss';

export const metadata: Metadata = {
  title: APP_NAME,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
