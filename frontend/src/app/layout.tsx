import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";
import { MotionProvider } from "@/components/MotionProvider";
import { CardGlow } from "@/components/fx/CardGlow";
import { THEME_BOOT_SCRIPT } from "@/lib/settings";

/* From the owner's design board: Playfair Display for headings, Inter for body text and UI. */
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

const LEAD =
  "NAVWatch records each fund's NAV after AMFI publishes it, and answers your questions with exact changes and dates. It never predicts.";

/** Absolute base for share images and links; set NEXT_PUBLIC_SITE_URL on Vercel. */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "NAVWatch – Daily NAV tracker for five HDFC funds",
  description: LEAD,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F1E9" },
    { media: "(prefers-color-scheme: dark)", color: "#F5F1E9" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" className={`${playfair.variable} ${inter.variable}`} suppressHydrationWarning>
      <body>
        {/* Apply the saved Light / Dark choice before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <MotionProvider>{children}</MotionProvider>
        <CardGlow />
      </body>
    </html>
  );
}
