import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NexusPlay | Gaming Lounge Operations",
  description:
    "Gaming center management for 2x PS5 and 4x PS4 with customer QR check-in, live timers, 5-minute dual alerts, and admin control.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#09090b] text-zinc-100 font-sans min-h-screen flex flex-col antialiased selection:bg-red-600/30 selection:text-red-200">
        {children}
      </body>
    </html>
  );
}
