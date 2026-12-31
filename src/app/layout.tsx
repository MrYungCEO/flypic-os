import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";
import { StructuredData } from "@/components/StructuredData";
import { AuthRequiredProvider } from "@/contexts/AuthRequiredContext";
import { CookieConsent } from "@/components/CookieConsent";
import IncidentBanner from "@/components/status/IncidentBanner";
import { headers } from "next/headers";
import { LOCAL_ROUTE_HEADER, isDesktopBuild } from "@/lib/desktop/mode";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://flypic.ai';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export const metadata: Metadata = {
  // Basic
  title: {
    default: 'FlyPic - Generate Anything On The Fly',
    template: '%s | FlyPic',
  },
  description: 'Generate stunning 4K images, videos, and designs at the speed of AI. Professional-grade creative studio with face swap, motion transfer, workflow builder, and AI design agent. Free to start.',
  
  // Keywords
  keywords: [
    'AI image generator',
    'AI video creator',
    'image generation',
    'AI art',
    'text to image',
    'AI design tool',
    'image editing AI',
    'creative AI',
    'FLUX AI',
    'AI studio',
    'graphic design AI',
    'AI content creation',
    'face swap AI',
    'AI storyboard',
    'motion transfer',
  ],

  // Authors & Creator
  authors: [{ name: 'FlyPic', url: siteUrl }],
  creator: 'FlyPic',
  publisher: 'FlyPic',

  // Icons
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.png', type: 'image/png', sizes: '32x32' },
    ],
    apple: [
      { url: '/favicon.png', sizes: '180x180', type: 'image/png' },
    ],
    shortcut: '/icon.svg',
  },

  // Manifest
  manifest: '/manifest.json',

  // Open Graph
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: siteUrl,
    siteName: 'FlyPic',
    title: 'FlyPic - Generate Anything On The Fly',
    description: 'Generate stunning 4K images, videos, and designs at the speed of AI. Professional-grade creative studio with face swap, motion transfer, workflow builder, and AI design agent.',
    images: [
      {
        url: `${siteUrl}/og-image.png`,
        width: 1200,
        height: 630,
        alt: 'FlyPic - Generate Anything On The Fly',
      },
    ],
  },

  // Twitter
  twitter: {
    card: 'summary_large_image',
    title: 'FlyPic - Generate Anything On The Fly',
    description: 'Generate stunning 4K images, videos, and designs at the speed of AI. Professional-grade creative studio with face swap, motion transfer, workflow builder, and AI design agent.',
    images: [`${siteUrl}/og-image.png`],
    creator: '@flypicai',
  },

  // Robots
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },

  // Verification (add your IDs)
  verification: {
    // google: 'your-google-verification-code',
    // yandex: 'your-yandex-verification-code',
  },

  // App Links
  alternates: {
    canonical: siteUrl,
  },

  // Category
  category: 'technology',

  // Other
  applicationName: 'FlyPic',
  referrer: 'origin-when-cross-origin',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Desktop app, local-only routes (set by the middleware): no Clerk, no cloud
  // widgets — these pages must render offline. The header is only read in the
  // desktop build, so the hosted site's pages stay static.
  if (isDesktopBuild() && (await headers()).get(LOCAL_ROUTE_HEADER) === '1') {
    return (
      <html lang="en">
        <body className={`${geistSans.variable} ${geistMono.variable} antialiased bg-[#08080c]`}>
          {children}
        </body>
      </html>
    );
  }

  return (
    <ClerkProvider>
      <html lang="en">
        <head>
          <StructuredData />
        </head>
        <body
          className={`${geistSans.variable} ${geistMono.variable} antialiased`}
        >
          <AuthRequiredProvider>
            <IncidentBanner />
            {children}
            <CookieConsent />
          </AuthRequiredProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
