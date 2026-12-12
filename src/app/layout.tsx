import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Company OS | VEXRDS Operations Platform",
    template: "%s | Company OS",
  },
  description:
    "Unified business operating platform for industrial printing machinery sales, field engineering, customers, and management.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-canvas text-text-primary">{children}</body>
    </html>
  );
}
