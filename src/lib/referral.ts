import type { ReferralSource } from "@prisma/client";

export const REFERRAL_LABEL: Record<ReferralSource, string> = {
  MEMBER: "Recomendación de un alumno",
  STAFF: "Recomendación de un profesor o del equipo",
  ADVERTISING: "Publicidad o anuncios",
  SOCIAL_MEDIA: "Redes sociales",
  OTHER: "Otros medios",
};

export const REFERRAL_OPTIONS = Object.entries(REFERRAL_LABEL).map(([value, label]) => ({
  value: value as ReferralSource,
  label,
}));

export const GUARDIAN_RELATIONSHIPS = ["Madre", "Padre", "Tutor/a legal", "Abuelo/a", "Tío/a", "Hermano/a", "Otro"];
