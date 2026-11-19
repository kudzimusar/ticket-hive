import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "NGOMA — Business Plan | Africa's Live Events Operating System",
  description: "Ngoma is a pan-African ticketing, payments and settlement platform — a business plan to match and exceed Ticketmaster in Africa. Download the full 36-worksheet plan.",
  keywords: ["NGOMA", "business plan", "ticketing", "Africa", "live events", "mobile money", "REA"],
  authors: [{ name: "NGOMA (working title)" }],
  icons: {
    icon: "https://z-cdn.chatglm.cn/z-ai/static/logo.svg",
  },
  openGraph: {
    title: "NGOMA — Something better than Ticketmaster. Built for Africa.",
    description: "A pan-African ticketing, payments and settlement platform. Read the plan and download the full business plan workbook.",
    siteName: "NGOMA (working title)",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "NGOMA — Something better than Ticketmaster. Built for Africa.",
    description: "A pan-African ticketing, payments and settlement platform. Read the plan and download the workbook.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
