"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ButtonLink } from "@/components/ui/button-link";
import { addToBag, type BagLine } from "@/lib/bag";
import { updateBag, useBagReady } from "./bag-store";

type Piece = BagLine & { available: number };

/** Adds a reminder's pieces to this device's bag (what is already there stays), then opens the bag. */
export function RestoreBag({ pieces, found }: { pieces: Piece[]; found: boolean }) {
  const router = useRouter();
  const ready = useBagReady();
  const done = useRef(false);

  useEffect(() => {
    if (!ready || done.current || pieces.length === 0) return;
    done.current = true;
    updateBag((bag) =>
      pieces.reduce((b, { available, ...line }) => (b.lines.some((l) => l.variantId === line.variantId) ? b : addToBag(b, line, available)), bag),
    );
    router.replace("/bag");
  }, [ready, pieces, router]);

  if (pieces.length > 0) return <p role="status" className="py-16 text-center text-sm text-stone">Putting your pieces back in your bag…</p>;
  return (
    <div className="py-16 text-center">
      <h1 className="font-display text-3xl font-light text-ink">{found ? "These pieces are no longer available" : "This link has expired"}</h1>
      <p className="mt-3 text-sm text-stone">{found ? "Everything in that bag has sold out or left the shop." : "Bag reminders last a week."} Have a look at what is new.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/new">New in</ButtonLink>
        <ButtonLink href="/" variant="outline">Home</ButtonLink>
      </div>
    </div>
  );
}
