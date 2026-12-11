import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Comprobantes de gastos (fotos o PDF) viajan en el formulario.
    serverActions: { bodySizeLimit: "6mb" },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },
};

export default nextConfig;
