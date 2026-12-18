import type { Metadata } from "next";
import { Inter, Poppins } from "next/font/google";
import { AppFrame } from "@/app/components/app-frame";
import { SCRIPT_TEMA_INICIAL } from "@/app/lib/tema";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
}); 

/* Serif editorial para los titulares de la portada. */
const poppins = Poppins ({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  title: {
    default: "Nexo ERP",
    template: "%s | Nexo ERP",
  },
  description:
    "Gestiona clientes, productos, inventario, ventas y operaciones de tu empresa desde Nexo ERP.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    siteName: "Nexo ERP",
    type: "website",
    locale: "es_UY",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${inter.variable} ${poppins.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <script
          id="tema-inicial"
          dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA_INICIAL }}
        />
        <AppFrame>{children}</AppFrame>
      </body>
    </html>
  );
}
