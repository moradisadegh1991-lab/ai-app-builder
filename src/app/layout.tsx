import type { Metadata, Viewport } from "next";
import { Vazirmatn } from "next/font/google";
import { LanguageProvider } from "@/components/LanguageProvider";
import { SupportWidget } from "@/components/SupportWidget";
import { langDir } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "glisse/styles.css";
import "./globals.css";

// Self-hosted at build time: no request to Google Fonts from the visitor's browser.
const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  display: "swap",
  variable: "--font-vazirmatn",
});

export const metadata: Metadata = {
  title: "Idea2App AI — از ایده تا محصول، با تیم هوش مصنوعی",
  description:
    "ایده‌ات را با تیمی از ایجنت‌های متخصص به وب‌سایت یا اپ Android تبدیل کن؛ از طراحی و کدنویسی تا ارزیابی و انتشار.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1612" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const initialLang = await getServerLanguage();
  const dir = langDir(initialLang);

  return (
    // data-theme is replaced before first paint by THEME_INIT_SCRIPT, hence suppressHydrationWarning.
    <html lang={initialLang} dir={dir} data-theme="light" className={vazirmatn.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh font-sans">
        <LanguageProvider initialLang={initialLang}>
          {children}
          <SupportWidget />
        </LanguageProvider>
      </body>
    </html>
  );
}
