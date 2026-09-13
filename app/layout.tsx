import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Bitter, Inter } from "next/font/google";
import "./globals.css";
import OutboxFlusher from "@/components/OutboxFlusher";

const bitter = Bitter({
  variable: "--font-bitter",
  subsets: ["latin", "latin-ext", "cyrillic"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext", "cyrillic"],
});

export const metadata: Metadata = {
  title: "Claudelingo",
  description: "Персональный тренажёр литовского языка",
  applicationName: "Claudelingo",
  appleWebApp: { capable: true, title: "Claudelingo", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#dfa31f",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ru"
      // data-theme ставится скриптом до гидрации — расхождение ожидаемо
      suppressHydrationWarning
      className={`${bitter.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* тема из настроек — до гидрации, чтобы не мигало */}
        <Script id="theme-init" strategy="beforeInteractive">
          {"(function(){try{var s=JSON.parse(localStorage.getItem('claudelingo-settings-v1')||'{}');if(s.theme==='dark'||s.theme==='light'){document.documentElement.dataset.theme=s.theme;}}catch(e){}})();"}
        </Script>
        <OutboxFlusher />
        {children}
      </body>
    </html>
  );
}
