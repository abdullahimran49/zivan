"use client";

import { usePathname } from "next/navigation";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { chatOpening, whatsappLink } from "@/lib/contact";

/**
 * The round WhatsApp button: one tap opens a chat with the shop's own number (a plain wa.me link,
 * so it needs no WhatsApp Business API), with a first message that fits the page typed in. The
 * shopper can change it, and nothing is sent until they press send.
 */
export function WhatsAppButton({ e164, site }: { e164: string; site: string }) {
  const pathname = usePathname();
  return (
    <a
      href={whatsappLink(e164, chatOpening(pathname, site))}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp (opens WhatsApp)"
      className="flex h-14 w-14 items-center justify-center rounded-full bg-whatsapp text-paper shadow-lg shadow-ink/20 transition-shadow duration-300 animate-fade-in hover:shadow-xl hover:shadow-ink/30"
    >
      <WhatsAppIcon className="h-8 w-8" />
    </a>
  );
}
