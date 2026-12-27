import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import { AppFrame } from "@/app/components/app-frame";
import { PwaRuntime } from "@/app/components/pwa-runtime";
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
    default: "ProNexoHub",
    template: "%s | ProNexoHub",
  },
  description:
    "Gestiona clientes, productos, inventario, ventas y operaciones de tu empresa desde ProNexoHub.",
  applicationName: "ProNexoHub",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black",
    title: "ProNexoHub",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/nexo-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/nexo-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  alternates: {
    canonical: "/",
  },
  openGraph: {
    siteName: "ProNexoHub",
    type: "website",
    locale: "es_UY",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#090a0d" },
    { media: "(prefers-color-scheme: light)", color: "#f4f1e8" },
  ],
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
        <PwaRuntime />
      </body>
    </html>
  );
}
