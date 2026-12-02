import type { Metadata } from "next";
import { BagView } from "@/components/bag/bag-view";

export const metadata: Metadata = {
  title: "Your bag",
  robots: { index: false },
};

export default function BagPage() {
  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-8 md:px-10 md:pb-28 md:pt-12">
      <h1 className="font-display text-4xl font-light text-ink md:text-5xl">Your bag</h1>
      <div className="mt-8">
        <BagView />
      </div>
    </div>
  );
}
