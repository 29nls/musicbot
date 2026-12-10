import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import localFont from 'next/font/local';
import './globals.css';

export const metadata: Metadata = {
  title: 'Harmony | Dashboard',
  description: 'Melihat dan mengubah konfigurasi bot Harmony untuk server Discord Anda.',
};

const ppDisplay = localFont({
  src: './fonts/PPNikkeiMaru-Ultrabold.woff2',
  weight: '800',
  variable: '--font-pp-display',
  display: 'swap',
});
const ppRegular = localFont({
  src: './fonts/PPNikkeiMaru-Regular.woff2',
  weight: '400',
  variable: '--font-pp-regular',
  display: 'swap',
});
const gtEra = localFont({
  src: './fonts/GT-Era-Text-Light.woff2',
  weight: '200',
  variable: '--font-gt-era',
  display: 'swap',
});
const charles = localFont({
  src: './fonts/CharlesRosie.woff2',
  weight: '400',
  variable: '--font-charles',
  display: 'swap',
});

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={`${ppDisplay.variable} ${ppRegular.variable} ${gtEra.variable} ${charles.variable}`}>
      <body
        style={{
          margin: 0,
          fontFamily: 'var(--font-body)',
          background: 'var(--surface)',
          color: 'var(--ink)',
          lineHeight: 1.5,
        }}
      >
        <div style={{ maxWidth: 960, margin: '0 auto', padding: '32px 20px 64px' }}>{children}</div>
      </body>
    </html>
  );
}
