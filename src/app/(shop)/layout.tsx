import { Suspense } from "react";
import { PageViews } from "@/components/analytics/page-views";
import { AssistantDialog } from "@/components/assistant/assistant-dialog";
import { AssistantLauncher } from "@/components/assistant/assistant-launcher";
import { BagDrawer } from "@/components/bag/bag-drawer";
import { ChatDock } from "@/components/chat/chat-dock";
import { LiveWhatsApp } from "@/components/chat/live-whatsapp";
import { AnnouncementBarSpace, LiveAnnouncementBar } from "@/components/site/announcement-bar";
import { Footer } from "@/components/site/footer";
import { Header } from "@/components/site/header";
import { assistantEnabled } from "@/lib/assistant/provider";

export default function ShopLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <a href="#main" className="label sr-only z-50 bg-ink px-4 py-3 text-paper focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <Suspense fallback={<AnnouncementBarSpace />}>
        <LiveAnnouncementBar />
      </Suspense>
      <Header assistant={assistantEnabled()} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer />
      {/* Follows the address (to close on navigation), so it waits for the request; the page shell does not. */}
      <Suspense fallback={null}>
        <BagDrawer />
      </Suspense>
      {/* The shopping assistant's panel; closes on navigation, so like the bag it waits for the request. */}
      {assistantEnabled() && (
        <Suspense fallback={null}>
          <AssistantDialog />
        </Suspense>
      )}
      {/* The chat buttons in the bottom corner. They follow the address, so they wait for the request. */}
      <Suspense fallback={null}>
        <ChatDock>
          <Suspense fallback={null}>
            <LiveWhatsApp />
          </Suspense>
          {assistantEnabled() && <AssistantLauncher />}
        </ChatDock>
      </Suspense>
      {/* Reads the address, so it waits for the request; the page shell does not. */}
      <Suspense fallback={null}>
        <PageViews />
      </Suspense>
    </>
  );
}
