import type { Metadata } from 'next';
import { AuthHashGuard } from '@/components/AuthHashGuard';
import { ThemeSync } from '@/components/ThemeToggle';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import './globals.css';
import './components.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'AtheLix: Sports and esports, connected',
    template: '%s | AtheLix',
  },
  description: 'Follow teams, clubs, leagues, and schedules with consented player announcements and member networking.',
  openGraph: {
    title: 'AtheLix: Sports and esports, connected',
    description: 'Follow teams, clubs, leagues, and schedules with consented player announcements and member networking.',
    siteName: 'AtheLix',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AtheLix: Sports and esports, connected',
    description: 'Follow teams, clubs, leagues, and schedules with consented player announcements and member networking.',
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ThemeSync />
        <AuthHashGuard />
        {children}
      </body>
    </html>
  );
}
