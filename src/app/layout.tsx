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
  title: "TicketHive — Where Africa Gathers | Brand Book & Business Plan",
  description:
    "TicketHive is Africa's live-events operating system: a Ticketmaster-grade ticketing, payments and settlement platform engineered for African realities. Explore the brand identity system and download the full 39-worksheet business plan.",
  keywords: [
    "TicketHive",
    "ticketing",
    "Africa",
    "live events",
    "mobile money",
    "brand identity",
    "business plan",
    "REA",
  ],
  authors: [{ name: "TicketHive" }],
  openGraph: {
    title: "TicketHive — Where Africa Gathers",
    description:
      "A Ticketmaster-grade ticketing platform engineered for Africa. The brand identity system and the full business plan, in one hive.",
    siteName: "TicketHive",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TicketHive — Where Africa Gathers",
    description:
      "A Ticketmaster-grade ticketing platform engineered for Africa. Brand book + full business plan.",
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
        className={`${geistSans.variable} ${geistMono.variable} ${outfit.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
