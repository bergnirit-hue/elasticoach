import type { Metadata } from "next";
import { Assistant, Secular_One } from "next/font/google";
import "./globals.css";
import { AccessibilityWidget } from "./_components/AccessibilityWidget";
import { A11Y_BOOT_SCRIPT } from "@/lib/a11y/prefs";

// Body text — supports Hebrew, variable weight.
const assistant = Assistant({
  subsets: ["hebrew", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-assistant",
  display: "swap",
});

// Display / headings — the warm single-weight face from the original app.
const secular = Secular_One({
  subsets: ["hebrew", "latin"],
  weight: "400",
  variable: "--font-secular",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Elasticoach",
  description: "אפליקציית ליווי תזונה ואימון למאמנים ומתאמנים",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the boot script below adds the user's saved
    // accessibility data-* attributes to <html> before React hydrates.
    <html
      lang="he"
      dir="rtl"
      className={`${assistant.variable} ${secular.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies saved accessibility choices before first paint. Static
            string from our own code — no user input, no third-party script. */}
        <script dangerouslySetInnerHTML={{ __html: A11Y_BOOT_SCRIPT }} />
      </head>
      <body className="antialiased">
        {children}
        <AccessibilityWidget />
      </body>
    </html>
  );
}
