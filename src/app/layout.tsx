import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { publicEnvironment } from "@/lib/env";
import { ThemeProvider } from "@/components/app-shell/theme-provider";
import { ToastProvider } from "@/components/ui/toast";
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f4" },
    { media: "(prefers-color-scheme: dark)", color: "#171a1a" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <ToastProvider>{children}</ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
