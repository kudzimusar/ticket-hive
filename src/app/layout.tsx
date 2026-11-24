import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { ThemeProvider } from "@/components/theme/theme-provider";

export const metadata: Metadata = {
  title: "TicketHive — Where Africa Gathers | Phase 2 Open · Home v3",
  description:
    "TicketHive is Africa's live-events operating system: discovery, all-in pricing, server-authoritative holds, mobile-money-to-card payments and rotating offline passes — engineered for Zimbabwe + South Africa. Phase 1 CLOSED at the exit review (Nov 22, 2026, 311 days early): 4/4 exit criteria, 3/3 go-lives, 8/8 lighthouses GREEN. Phase 2 is open with home page v3 at the global standard for ticketing: Kenya, Nigeria, Ghana + WhatsApp/USSD ordering + resale.",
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
    description: "Africa's live-events operating system — Phase 1 closed at the exit review, 311 days early. ZW · ZA live; KE · NG · GH next.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        {/* three-way theme (founder directive, 2026-11-25): Light is the
            corporate default; Dark keeps the original palette; System
            follows the OS. class strategy — see globals.css tokens. */}
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
