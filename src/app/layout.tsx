import type { Metadata } from 'next';
import './globals.css';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import WhatsAppButton from '@/components/support/WhatsAppButton';
import { Toaster } from '@/components/ui/toaster';
import { FirebaseClientProvider } from '@/firebase';

export const metadata: Metadata = {
  metadataBase: new URL('https://virtulink.vercel.app'),
  title: 'S.O.J VTU Hub | Instant Airtime, Data & Social Logs',
  description: 'The most reliable platform for airtime, data, social logs, and virtual numbers in Nigeria.',
  icons: {
    icon: [
      { url: '/favicon.png', sizes: '64x64', type: 'image/png' },
      { url: '/logo-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  openGraph: {
    title: 'S.O.J VTU Hub | Instant Airtime, Data & Social Logs',
    description: 'The most reliable platform for airtime, data, social logs, and virtual numbers in Nigeria.',
    url: 'https://virtulink.vercel.app',
    siteName: 'S.O.J VTU',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'S.O.J VTU Logo',
      },
    ],
    locale: 'en_NG',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'S.O.J VTU Hub | Instant Airtime, Data & Social Logs',
    description: 'The most reliable platform for airtime, data, social logs, and virtual numbers in Nigeria.',
    images: ['/og-image.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body className="font-body antialiased min-h-screen flex flex-col bg-background text-foreground bg-pattern">
        <FirebaseClientProvider>
          <Navbar />
          <main className="flex-1 flex flex-col">
            {children}
          </main>
          <Footer />
          <WhatsAppButton />
          <Toaster />
        </FirebaseClientProvider>
      </body>
    </html>
  );
}
