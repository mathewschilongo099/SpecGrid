import type { Metadata, Viewport } from 'next';
import './globals.css';
import { CompareProvider } from '@/context/CompareContext';
import Header from '@/components/Header';
import CompareBar from '@/components/CompareBar';

export const metadata: Metadata = {
  title: { default: 'SpecGrid · Compare phones, laptops & wearables', template: '%s · SpecGrid' },
  description: 'Full specifications, release status and side-by-side comparisons for phones, laptops, smartwatches and headphones.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4f46e5',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <CompareProvider>
          <Header />
          <main className="mx-auto min-h-[70vh] max-w-7xl px-4 pb-32 pt-6">{children}</main>
          <footer className="border-t border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            SpecGrid · Specifications may contain errors. Check with the manufacturer before buying.
          </footer>
          <CompareBar />
        </CompareProvider>
      </body>
    </html>
  );
}
