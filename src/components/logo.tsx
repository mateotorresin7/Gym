import Image from "next/image";

/** Emblema de la academia. Es decorativo: siempre va al lado del nombre. */
export function Logo() {
  return (
    <Image src="/logo.png" alt="" width={44} height={44} priority className="size-11 shrink-0" />
  );
}
