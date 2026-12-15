import "@fontsource-variable/onest";
import "@fontsource/unbounded/400.css";
import "@fontsource/unbounded/500.css";
import "@fontsource/unbounded/600.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";

import { Providers } from "@/components/shared/providers";

export const metadata: Metadata = {
  title: { default: "Smart Finance", template: "%s · Smart Finance" },
  description: "Личный бюджет, кошельки в UZS, USD, EUR и RUB, цели, подписки и ИИ-аналитика расходов.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1020" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
