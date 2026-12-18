import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans, Public_Sans } from 'next/font/google';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jakarta',
});

const publicSans = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-public-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
});

export const metadata: Metadata = {
  title: 'CCT Uttarakhand Tracker',
  description:
    'Role-based workforce attendance and coordinator roster console mapped from the CCT Uttarakhand tracking sheet.',
  openGraph: {
    title: 'CCT Uttarakhand Tracker',
    description:
      'Role-based workforce attendance and coordinator roster console mapped from the CCT Uttarakhand tracking sheet.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CCT Uttarakhand Tracker',
    description:
      'Role-based workforce attendance and coordinator roster console mapped from the CCT Uttarakhand tracking sheet.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${publicSans.variable} ${jetbrainsMono.variable}`}
    >
      <body suppressHydrationWarning>
        <ErrorBoundary>{children}</ErrorBoundary>
      </body>
    </html>
  );
}
