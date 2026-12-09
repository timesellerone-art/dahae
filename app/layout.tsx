import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { AccountProvider } from "@/components/account-provider";
import { PwaRegister } from "@/components/pwa-register";
import { DahaeHistory } from "@/lib/dahae-history";
import "./globals.css";

const SHARE_DESCRIPTION = "OBRA는 생활·비즈니스 AI 비서입니다. 보험증권과 계약서를 정밀 분석하고, 주유소·사업자·생활 정보를 바로 알려 줍니다.";

export const metadata: Metadata = {
  metadataBase: new URL("https://dahae-omega.vercel.app"),
  title: {
    default: "OBRA",
    template: "%s · OBRA",
  },
  description: SHARE_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: "https://dahae-omega.vercel.app",
    title: "OBRA · 생활·비즈니스 AI 비서",
    description: SHARE_DESCRIPTION,
    siteName: "OBRA",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "OBRA 생활·비즈니스 AI 비서" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "OBRA · 생활·비즈니스 AI 비서",
    description: SHARE_DESCRIPTION,
    images: ["/og.png"],
  },
  applicationName: "OBRA",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "64x64", type: "image/x-icon" },
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "OBRA",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0A0D0C",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full" data-font="md" suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-full antialiased">
        <Script id="dahae-height" strategy="beforeInteractive">
          {`try{var dahaeSetH=function(){var v=window.visualViewport&&window.visualViewport.height||0;var h=Math.round(Math.max(window.innerHeight||0,v||0,document.documentElement.clientHeight||0));if(h)document.documentElement.style.setProperty("--dahae-h",h+"px")};dahaeSetH();addEventListener("resize",dahaeSetH);addEventListener("orientationchange",dahaeSetH);if(window.visualViewport){visualViewport.addEventListener("resize",dahaeSetH);visualViewport.addEventListener("scroll",dahaeSetH)}var dahaeN=0;var dahaeT=setInterval(function(){dahaeSetH();if(++dahaeN>25)clearInterval(dahaeT)},80)}catch(e){}`}
        </Script>
        <Script src="https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js" strategy="afterInteractive" />
        <DahaeHistory />
        <PwaRegister />
        <AccountProvider>{children}</AccountProvider>
      </body>
    </html>
  );
}
