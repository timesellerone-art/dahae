import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { FontSizeProvider } from "@/components/font-size";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "다해줘",
    template: "%s · 다해줘",
  },
  description: "말하거나 찍으면 바로 도와주는 생활 비서",
  applicationName: "다해줘",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192" }],
  },
  appleWebApp: {
    capable: true,
    title: "다해줘",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#1B4332",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full" data-font="md" suppressHydrationWarning>
      <body className="min-h-full antialiased">
        <Script id="dahae-font" strategy="beforeInteractive">
          {`try{if(localStorage.getItem("dahae-font")==="lg")document.documentElement.dataset.font="lg"}catch(e){}`}
        </Script>
        <Script id="dahae-exit-guard" strategy="beforeInteractive">
          {`try{if(location.pathname==="/"){var held=history.state&&typeof history.state.dahaeHold==="number"?history.state.dahaeHold:0;while(held<2){var b=history.state&&typeof history.state==="object"?history.state:{};held++;history.pushState(Object.assign({},b,{dahaeView:true,dahaeExit:true,dahaeHold:held}),"");}}}catch(e){}`}
        </Script>
        <Script src="https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js" strategy="afterInteractive" />
        <FontSizeProvider>
          <PwaRegister />
          {children}
        </FontSizeProvider>
      </body>
    </html>
  );
}
