"use client";

import { useEffect, useRef, useState } from "react";

import { Checkbox } from "./ui";

const MAX_SIDE = 400;

/** Achica la imagen en el navegador a 400 px y la pasa a JPEG (~30–60 KB). */
async function shrink(file: Blob): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!blob) throw new Error("No se pudo procesar la imagen.");
  return new File([blob], "foto.jpg", { type: "image/jpeg" });
}

/**
 * Selector de foto del alumno: desde un archivo, con la cámara del celular o
 * con la webcam de la PC de recepción («Sacar foto»). La imagen se achica antes
 * de enviarse y viaja con el formulario en el campo "photo".
 */
export function PhotoPicker({ currentUrl }: { currentUrl?: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(currentUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const use = async (file: Blob) => {
    const input = inputRef.current;
    if (!input) return;
    const small = await shrink(file);
    const dt = new DataTransfer();
    dt.items.add(small);
    input.files = dt.files;
    setPreview(URL.createObjectURL(small));
    setRemove(false);
  };

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    if (!file) return;
    try {
      await use(file);
    } catch {
      setError("No se pudo leer la imagen. Probá con otra.");
      e.target.value = "";
    }
  };

  const stopCamera = () => {
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
  };

  const startCamera = async () => {
    setError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 800 } },
        audio: false,
      });
      setStream(s);
    } catch {
      setError("No se pudo abrir la cámara. Revisá el permiso del navegador.");
    }
  };

  const capture = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    // Recorte cuadrado del centro, como la foto del carnet.
    const side = Math.min(video.videoWidth, video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    canvas
      .getContext("2d")!
      .drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, side, side);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    stopCamera();
    if (blob) await use(blob).catch(() => setError("No se pudo guardar la foto."));
  };

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
  }, [stream]);
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);

  // Se decide después de montar, para que el HTML del servidor y del navegador coincidan.
  const [hasCamera, setHasCamera] = useState(false);
  useEffect(() => setHasCamera(!!navigator.mediaDevices?.getUserMedia), []);

  return (
    <div className="flex items-center gap-4">
      <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-ink-800 text-xs text-ink-500">
        {preview && !remove ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Foto del alumno" className="size-full object-cover" />
        ) : (
          "Sin foto"
        )}
      </div>
      <div className="space-y-2">
        <input
          ref={inputRef}
          type="file"
          name="photo"
          accept="image/*"
          onChange={onChange}
          className="block text-xs text-ink-300 file:mr-3 file:rounded-lg file:border-0 file:bg-ink-800 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink-100 hover:file:bg-ink-700"
        />
        {stream ? (
          <div className="space-y-2">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="aspect-square w-48 rounded-xl bg-black object-cover"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={capture}
                className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-500"
              >
                Tomar foto
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-lg bg-ink-800 px-3 py-2 text-xs font-semibold text-ink-200 hover:bg-ink-700"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          hasCamera && (
            <button
              type="button"
              onClick={startCamera}
              className="rounded-lg bg-ink-800 px-3 py-2 text-xs font-semibold text-ink-100 hover:bg-ink-700"
            >
              Sacar foto con la cámara
            </button>
          )
        )}
        {currentUrl && (
          <Checkbox
            name="removePhoto"
            label="Quitar la foto"
            checked={remove}
            onChange={(e) => {
              setRemove(e.target.checked);
              if (e.target.checked && inputRef.current) inputRef.current.value = "";
            }}
          />
        )}
        {error && <p className="text-xs text-rose-400">{error}</p>}
      </div>
    </div>
  );
}
