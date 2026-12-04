import type { Metadata, Viewport } from "next";
import "./globals.css";
import { config } from "@/lib/config";

export const metadata: Metadata = {
  metadataBase: config.siteUrl ? new URL(config.siteUrl) : undefined,
  title: { default: `Research Publications | ${config.siteName}`, template: `%s | ${config.siteName}` },
  description: "Explore academic research, scientific publications and technical innovations.",
  openGraph: { type: "website", siteName: config.siteName },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1f3a68" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white">{children}</body>
    </html>
  );
}
