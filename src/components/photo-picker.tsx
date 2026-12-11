"use client";

import { useRef, useState } from "react";

import { Checkbox } from "./ui";

const MAX_SIDE = 400;

/** Achica la imagen en el navegador a 400 px y la pasa a JPEG (~30–60 KB). */
async function shrink(file: File): Promise<File> {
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
 * Selector de foto del alumno: desde un archivo o, en celular/tablet, con la
 * cámara. La imagen se achica antes de enviarse y viaja con el formulario en
 * el campo "photo".
 */
export function PhotoPicker({ currentUrl }: { currentUrl?: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(currentUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    if (!file) return;
    try {
      const small = await shrink(file);
      const dt = new DataTransfer();
      dt.items.add(small);
      e.target.files = dt.files;
      setPreview(URL.createObjectURL(small));
      setRemove(false);
    } catch {
      setError("No se pudo leer la imagen. Probá con otra.");
      e.target.value = "";
    }
  };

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
