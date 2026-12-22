import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

const appBaseUrl =
  process.env.NEXT_PUBLIC_APP_URL && process.env.NEXT_PUBLIC_APP_URL.startsWith("http")
    ? process.env.NEXT_PUBLIC_APP_URL
    : "https://vexrds-os.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(appBaseUrl),
  title: {
    default: "Company OS | VEXRDS Operations Platform",
    template: "%s | Company OS",
  },
  description:
    "Unified business operating platform for industrial printing machinery sales, field engineering, customers, and management.",
  openGraph: {
    type: "website",
    title: "Company OS | VEXRDS Operations Platform",
    description:
      "Unified business operating platform for industrial printing machinery sales, field engineering, customers, and management.",
    siteName: "Company OS",
  },
  twitter: {
    card: "summary_large_image",
    title: "Company OS | VEXRDS Operations Platform",
    description:
      "Unified business operating platform for industrial printing machinery sales, field engineering, customers, and management.",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-canvas text-text-primary">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
