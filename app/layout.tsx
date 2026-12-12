import type { Metadata } from "next";
import { DM_Sans } from "next/font/google";
import { APP_BRANDING } from "@/lib/branding";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
});

export const metadata: Metadata = {
  applicationName: APP_BRANDING.name,
  title: `${APP_BRANDING.name} - ${APP_BRANDING.definition}`,
  description: `${APP_BRANDING.name}. ${APP_BRANDING.tagline}. ${APP_BRANDING.description}`,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={dmSans.variable}>
      <body className="min-h-screen antialiased bg-[#F4F7FA] text-[#18304B]">
        {children}
      </body>
    </html>
  );
}
