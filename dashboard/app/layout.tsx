import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Harmony | Dashboard',
  description: 'Melihat dan mengubah konfigurasi bot Harmony untuk server Discord Anda.',
};

/**
 * Body tanpa style inline: `margin`, `font-family`, `background`, `color`, dan
 * `line-height` sudah ditetapkan di `globals.css`. Dua sumber untuk properti yang
 * sama berarti perubahan token di CSS bisa kalah oleh inline style tanpa terlihat.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
