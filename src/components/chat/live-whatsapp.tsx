import { connection } from "next/server";
import { contactFrom } from "@/lib/contact";
import { siteUrl } from "@/lib/seo";
import { getStoreSettings } from "@/lib/settings";
import { WhatsAppButton } from "./whatsapp-button";

/**
 * The WhatsApp button once the shop's number is saved at /admin/settings; nothing before that.
 * Read after the request starts, like the footer's contact, so the layout shell never reads settings.
 */
export async function LiveWhatsApp() {
  await connection();
  const { whatsapp } = contactFrom((await getStoreSettings()).shop);
  return whatsapp && <WhatsAppButton e164={whatsapp.e164} site={siteUrl()} />;
}
