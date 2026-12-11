import "server-only";

import QRCode from "qrcode";

/**
 * Genera el QR del carnet del alumno como data URL (PNG). El contenido del QR
 * es sólo `qrToken` — un identificador opaco sin datos personales, que sólo
 * tiene sentido buscado contra esta base.
 */
export async function memberQrDataUrl(qrToken: string) {
  return QRCode.toDataURL(qrToken, {
    margin: 1,
    width: 320,
    color: { dark: "#0b0b0e", light: "#ffffff" },
  });
}

/** El mismo QR como PNG, para adjuntarlo o servirlo en los correos. */
export async function memberQrPng(qrToken: string): Promise<Buffer> {
  return QRCode.toBuffer(qrToken, {
    margin: 1,
    width: 400,
    color: { dark: "#0b0b0e", light: "#ffffff" },
  });
}
