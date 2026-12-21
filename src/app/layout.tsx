import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "ZAYRO | Gestão para barbearias", description: "Gestão simples e inteligente para barbearias." };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
