import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PDF Insight AI",
  description: "Analise PDFs com IA e gere resumos, pontos principais e insights.",
  icons: {
    icon: "/icon.svg"
  },
  openGraph: {
    title: "PDF Insight AI",
    description: "Transforme PDFs em resumos claros com IA.",
    type: "website"
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
