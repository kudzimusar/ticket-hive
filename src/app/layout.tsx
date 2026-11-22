import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

export const metadata: Metadata = {
  title: "TicketHive — Where Africa Gathers | Phase 1 Long Run",
  description:
    "TicketHive is Africa's live-events operating system: discovery, all-in pricing, server-authoritative holds, mobile-money-to-card payments and rotating offline passes — engineered for Zimbabwe + South Africa. Phase 1 long run: sprints S1–S8 cleared, the MVP cut GO recorded — the GA lane is open toward the ZW/ZA lighthouses and the Sep 30 exit review.",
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
      <body className="antialiased bg-[#221A12] text-[#FAF5EC]">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
