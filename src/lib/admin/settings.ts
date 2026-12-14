import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { SETTING_KEYS } from "@/lib/settings";
import { audit } from "@/lib/staff/audit";
import type { Staff } from "@/lib/staff/session";
import {
  codSchema,
  deliverySchema,
  parseCod,
  parseDelivery,
  parseShop,
  parseTemplates,
  shopSchema,
  templatesSchema,
  type CodRules,
  type DeliverySettings,
  type ShopInfo,
  type Templates,
} from "@/lib/store-settings";

/**
 * Saving the shop's settings (/admin/settings). Each section is one Setting row, written under its
 * own advisory lock with a version check (the row's save time when the form was opened), so two
 * people editing at once never overwrite each other unseen, and audited in the same transaction.
 * Callers run `updateTag(SETTINGS_TAG)` afterwards.
 */

type Tx = Prisma.TransactionClient;

export class SettingsError extends Error {
  constructor(
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

/** The version of a section never saved. */
export const NEVER_SAVED = "none";

const LEGACY_DELIVERY_KEYS = ["deliveryFeeMinor", "freeShippingThresholdMinor", "reservationMinutes"];

const sections = {
  delivery: { key: SETTING_KEYS.delivery, schema: deliverySchema, action: "settings.delivery" },
  shop: { key: SETTING_KEYS.shop, schema: shopSchema, action: "settings.shop" },
  templates: { key: SETTING_KEYS.templates, schema: templatesSchema, action: "settings.templates" },
  cod: { key: SETTING_KEYS.cod, schema: codSchema, action: "settings.cod" },
} as const;
export type Section = keyof typeof sections;
type Value<S extends Section> = S extends "delivery" ? DeliverySettings : S extends "shop" ? ShopInfo : S extends "cod" ? CodRules : Templates;

const env = () => ({ whatsapp: process.env.CONTACT_WHATSAPP, email: process.env.CONTACT_EMAIL });

async function read<S extends Section>(tx: Tx | typeof db, section: S): Promise<{ value: Value<S>; version: string; savedAt: Date | null }> {
  const key = sections[section].key;
  const rows = await tx.setting.findMany({ where: { key: { in: section === "delivery" ? [key, ...LEGACY_DELIVERY_KEYS] : [key] } } });
  const row = rows.find((r) => r.key === key);
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, unknown>;
  const value =
    section === "delivery"
      ? parseDelivery(row?.value, stored)
      : section === "shop"
        ? parseShop(row?.value, env())
        : section === "cod"
          ? parseCod(row?.value)
          : parseTemplates(row?.value);
  return { value: value as Value<S>, version: row ? row.updatedAt.toISOString() : NEVER_SAVED, savedAt: row?.updatedAt ?? null };
}

/** A section as the dashboard edits it: the saved value (or the defaults) and its version. */
export const getSettingForEdit = <S extends Section>(section: S) => read(db, section);

/**
 * Saves one section. `value` is checked again here, whatever the caller did; `version` is the one the
 * form was opened with. Returns the new version.
 */
export async function saveSetting<S extends Section>(staff: Staff, section: S, value: Value<S>, version: string) {
  const { key, schema, action } = sections[section];
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new SettingsError("Please check the highlighted fields.");

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`zivan.setting.${key}`}))`;
    const before = await read(tx, section);
    if (before.version !== version) {
      throw new SettingsError("Someone else saved these settings after you opened them. Reload the page to see their changes, then make yours again.");
    }
    const json = parsed.data as Prisma.InputJsonValue;
    const row = await tx.setting.upsert({ where: { key }, update: { value: json }, create: { key, value: json } });
    // The three old delivery settings are folded into `delivery` on its first save.
    if (section === "delivery") await tx.setting.deleteMany({ where: { key: { in: LEGACY_DELIVERY_KEYS } } });
    await audit(tx, { staffId: staff.id, action, entity: "Setting", entityId: key, before: before.value, after: parsed.data });
    return { version: row.updatedAt.toISOString() };
  });
}
