import type { Metadata, Viewport } from "next";
import { DM_Sans, Kantumruy_Pro } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

const kantumruy = Kantumruy_Pro({
  variable: "--font-kantumruy",
  subsets: ["khmer"],
  weight: ["500", "600", "700"],
});

export async function generateMetadata(): Promise<Metadata> {
  return { title: "PostOne", description: (await getTranslations("site"))("intro") };
}

export const viewport: Viewport = { themeColor: "#7c3aed" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={await getLocale()} className={`${dmSans.variable} ${kantumruy.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
