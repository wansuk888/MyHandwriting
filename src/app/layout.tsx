import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { publicEnvironment } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: publicEnvironment.appName,
    template: "%s | MyHandwriting",
  },
  description: "A private workspace for collecting and working with personal handwriting samples.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
