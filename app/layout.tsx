import type { Metadata, Viewport } from "next";
import "./globals.css";
import { config } from "@/lib/config";

// Built per request so SITE_URL / GOOGLE_SITE_VERIFICATION set on the host take effect without a rebuild.
export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: config.siteUrl ? new URL(config.siteUrl) : undefined,
    title: { default: `Research Publications | ${config.siteName}`, template: `%s | ${config.siteName}` },
    description: "Explore academic research, scientific publications and technical innovations.",
    openGraph: { type: "website", siteName: config.siteName },
    // Google Search Console "HTML tag" verification code
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } } : {}),
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1f3a68" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white">{children}</body>
    </html>
  );
}
