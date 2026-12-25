import type { Metadata, Viewport } from "next";
import { Geist_Mono, Manrope, Noto_Sans } from "next/font/google";
import { ViewTransition } from "react";
import "./globals.css";
import { AssistantWidget } from "@/components/assistant/widget";

// The v3 design system's faces (app/v3.css): Noto Sans for text, Manrope for headings and figures, Geist Mono for identifiers.
const noto = Noto_Sans({ variable: "--font-noto", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Businessflow Dashboard", template: "%s · Businessflow Dashboard" },
  description: "Businessflow Dashboard – Laser Power & Infra: enquiry to payment, Kharagpur and Dhulagori",
  // In public/brand, which opens without sign-in: the browser asks for these with no cookie.
  manifest: "/brand/app.webmanifest",
  icons: { apple: "/brand/app-apple-180.png" },
  appleWebApp: { title: "Businessflow" },
};

export const viewport: Viewport = {
  themeColor: "#1e3a8a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${noto.variable} ${manrope.variable} ${geistMono.variable} h-full`} suppressHydrationWarning>
      <head>
        {/* The sidebar's collapsed state and dark mode, before paint (components/dash/sidebar.tsx, theme-toggle.tsx); the browser's install window (components/install-app.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("sidebar")==="collapsed")document.documentElement.dataset.sidebar="collapsed";if(localStorage.getItem("theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.installPrompt=e})` }} />
      </head>
      <body className="flex min-h-full flex-col">
        {/* Only a switch made from the nav fades (globals.css); a filter, a refresh or a poll changes the page at once. */}
        <ViewTransition default="none" update={{ nav: "page", default: "none" }}>
          {children}
        </ViewTransition>
        <AssistantWidget />
      </body>
    </html>
  );
}
