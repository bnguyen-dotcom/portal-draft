import type { Metadata } from "next";
import {
  Atkinson_Hyperlegible,
  Geist,
  Geist_Mono,
  Lora,
  Nunito,
} from "next/font/google";
import InlineScript from "./inline-script";
import { lookScript } from "./lib/look";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// People can choose these in Settings, so they only load once they're used.
const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  preload: false,
});

const lora = Lora({
  variable: "--font-lora",
  subsets: ["latin"],
  preload: false,
});

const atkinson = Atkinson_Hyperlegible({
  variable: "--font-atkinson",
  subsets: ["latin"],
  weight: ["400", "700"],
  preload: false,
});

export const metadata: Metadata = {
  title: "Sign in | Portal",
  description: "Sign in to your Portal account",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // The script below adds the person's look before React starts.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${nunito.variable} ${lora.variable} ${atkinson.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <InlineScript html={lookScript} />
        {children}
      </body>
    </html>
  );
}
