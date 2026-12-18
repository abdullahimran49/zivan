import { headers } from "next/headers";
import { connection } from "next/server";
import { Fragment } from "react";
import { readHomeDraft } from "@/lib/admin/homepage";
import { getHomeContent } from "@/lib/home-content";
import { PREVIEW_HEADER } from "@/lib/homepage";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";

/**
 * The bar above the header, edited by the client with the home page (/admin/homepage). Phones show
 * the first message; wider screens show them all, separated by a gold diamond.
 */
export function AnnouncementBar({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <div className="bg-ink text-paper">
      <p className="label mx-auto max-w-[1440px] px-4 py-2.5 text-center text-[0.62rem]">
        {messages.map((m, i) =>
          i === 0 ? (
            <Fragment key={i}>{m}</Fragment>
          ) : (
            <span key={i} className="hidden sm:inline">
              <span className="mx-2 text-gold" aria-hidden>◆</span> {m}
            </span>
          ),
        )}
      </p>
    </div>
  );
}

/** Same height as the bar, shown in the page shell while the live messages stream in. */
export function AnnouncementBarSpace() {
  return (
    <div className="bg-ink" aria-hidden>
      <p className="label px-4 py-2.5 text-[0.62rem]">&nbsp;</p>
    </div>
  );
}

/**
 * The published messages. Read at request time inside the layout's Suspense hole: a cached read in
 * the shop layout itself would tie every page's prerendered shell to the home tag, and each publish
 * would re-render every page in the background (see CLAUDE.md).
 */
export async function LiveAnnouncementBar() {
  await connection();
  // The home page preview shows the draft's bar here, where it will be once published.
  if ((await headers()).get(PREVIEW_HEADER) === "home") {
    const staff = await getStaff();
    if (staff?.twoFactorEnabled && can(staff.role, "content.edit")) {
      const draft = await readHomeDraft();
      if (draft) return <AnnouncementBar messages={draft.announcement} />;
    }
  }
  const { announcement } = await getHomeContent();
  return <AnnouncementBar messages={announcement} />;
}
