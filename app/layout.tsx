import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// The same Roboto latin file the page used from Google, kept here so the static
// build does not depend on fonts.googleapis.com.
const roboto = localFont({
  src: "../fonts/roboto-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "Themes Scanner",
  description: "Which US stock themes are leading this morning. Research only. This is not advice.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${roboto.variable} antialiased`}>{children}</body>
    </html>
  );
}
