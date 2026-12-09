import { z } from "zod";
import type { InviteData } from "@/components/invite/types";

export const customerInvitationTextFields = {
  brideName: { label: "First name or title", max: 100 },
  groomName: { label: "Second name", max: 100 },
  venueName: { label: "Venue name", max: 160 },
  venueAddress: { label: "Venue address", max: 300 },
  customMessage: { label: "Invitation message", max: 700 },
} as const;

export const customerNameStyleSchema = z.object({
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  emphasis: z.enum(["regular", "bold", "italic", "bold-italic"]).optional(),
}).strict().refine(value => Object.keys(value).length > 0);

export type CustomerNameStyle = z.infer<typeof customerNameStyleSchema>;

export const customerInvitationTextSchema = z.object({
  revision: z.string().datetime(),
  text: z.object({
    brideName: z.string().trim().max(customerInvitationTextFields.brideName.max).optional(),
    groomName: z.string().trim().max(customerInvitationTextFields.groomName.max).optional(),
    venueName: z.string().trim().max(customerInvitationTextFields.venueName.max).optional(),
    venueAddress: z.string().trim().max(customerInvitationTextFields.venueAddress.max).optional(),
    customMessage: z.string().trim().max(customerInvitationTextFields.customMessage.max).optional(),
  }).strict().optional(),
  nameStyle: customerNameStyleSchema.optional(),
}).strict().refine(value => Boolean(value.nameStyle || Object.keys(value.text ?? {}).length));

export type CustomerInvitationText = z.infer<typeof customerInvitationTextSchema>;

const nameKeys = ["HERO.primaryName", "HERO.secondaryName"];
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function customerHeroCanBeStyled(value: unknown) {
  if (!Array.isArray(value)) return false;
  const heroes = value.filter(item => record(item).type === "HERO");
  const hero = record(heroes[0]);
  return heroes.length === 1 && hero.visible === true && hero.locked !== true;
}

export function customerNameStyleProperties(style: CustomerNameStyle) {
  return {
    ...(style.color ? { color: style.color } : {}),
    ...(style.emphasis ? {
      bold: ["bold", "bold-italic"].includes(style.emphasis),
      italic: ["italic", "bold-italic"].includes(style.emphasis),
    } : {}),
  };
}

export function customerNameStylePreview(styles: InviteData["elementStyles"], style: CustomerNameStyle) {
  const result = { ...styles };
  for (const key of nameKeys) result[key] = { ...result[key], ...customerNameStyleProperties(style) };
  return result;
}

/** Keep the stored raw section order and unknown properties exactly as authored. */
export function patchCustomerNameStyles(sectionConfig: unknown, style: CustomerNameStyle) {
  if (!Array.isArray(sectionConfig) || !customerHeroCanBeStyled(sectionConfig)) return null;
  return sectionConfig.map((section: unknown) => {
    const row = record(section);
    if (row.type !== "HERO") return section;
    const current = record(row.elementStyles);
    const properties = customerNameStyleProperties(style);
    return { ...row, elementStyles: {
      ...current,
      ...Object.fromEntries(nameKeys.map(key => [key, { ...record(current[key]), ...properties }])),
    } };
  });
}

export const customerEventDateSchema = z.object({
  revision: z.string().datetime(),
  date: z.string().regex(/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/).refine(value => {
    const date = new Date(value + "T00:00:00.000Z");
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
}).strict();
