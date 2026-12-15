import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { CartDrawer } from "@/components/layout/CartDrawer";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://azrance.netlify.app";
const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
const GSC_TOKEN = process.env.NEXT_PUBLIC_GSC_VERIFICATION;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "AZRANCE — Scents That Turn Heads | Luxury Eau De Parfum",
    template: "%s | AZRANCE",
  },
  description:
    "AZRANCE — Taha'if of Love. Luxury Eau De Parfum fragrances crafted in Mumbai. Some fragrances are worn. Some are remembered.",
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: SITE_URL,
    siteName: "AZRANCE",
    title: "AZRANCE — A Fragrance. A Statement.",
    description:
      "Scents That Turn Heads. Discover AZRANCE Eau De Parfum collections for Him, for Her, and Beyond The Boundaries.",
    images: ["/images/azrance/brand/hero-blue-intense.jpg"],
  },
  verification: GSC_TOKEN ? { google: GSC_TOKEN } : undefined,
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
        <link
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Inter:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-obsidian text-ivory font-sans antialiased selection:bg-gold selection:text-obsidian">
        {GA_ID && GA_ID !== "G-XXXXXXXXXX" && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${GA_ID}');`}
            </Script>
          </>
        )}
        <Navbar />
        <main className="min-h-screen">{children}</main>
        <Footer />
        <CartDrawer />
      </body>
    </html>
  );
}
