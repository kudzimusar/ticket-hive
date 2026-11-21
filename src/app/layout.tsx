import type { Metadata } from "next";
import { Geist, Geist_Mono, Outfit } from "next/font/google";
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

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "TicketHive — Where Africa Gathers | Phase 1 Long Run",
  description:
    "TicketHive is Africa's live-events operating system: discovery, all-in pricing, server-authoritative holds, mobile-money-to-card payments and rotating offline passes — engineered for Zimbabwe + South Africa. Phase 1 long run: sprints S1–S8 toward the MVP cut.",
  keywords: [
    "TicketHive",
    "ticketing",
    "Africa",
    "Zimbabwe",
    "South Africa",
    "live events",
    "mobile money",
    "EcoCash",
    "Paystack",
    "REA ledger",
    "PWA",
  ],
  authors: [{ name: "TicketHive" }],
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "TicketHive — Where Africa Gathers",
    description:
      "Discovery to rotating pass in one honest flow. Phase 1: SSR discovery, metered on-sales, promoter self-service — live.",
    siteName: "TicketHive",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TicketHive — Where Africa Gathers",
    description: "Africa's live-events operating system — Phase 1 long run, live.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${outfit.variable} antialiased bg-[#221A12] text-[#FAF5EC]`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
