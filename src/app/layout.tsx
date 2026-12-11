import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Warriors Chess — academia de artes marciales",
  description:
    "Alumnos, disciplinas, membresías, asistencias por QR/DNI y graduaciones en una sola plataforma.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Sin maximumScale: el alumno o el recepcionista tiene que poder ampliar.
  viewportFit: "cover",
  themeColor: "#0b0b0e",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
