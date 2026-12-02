/** Edited by the client from the dashboard (Setting "announcement"). Static text for the mockup. */
export function AnnouncementBar() {
  return (
    <div className="bg-ink text-paper">
      <p className="label mx-auto max-w-[1440px] px-4 py-2.5 text-center text-[0.62rem]">
        Cash on delivery across Pakistan
        <span className="hidden sm:inline">
          <span className="mx-2 text-gold" aria-hidden>◆</span> Free delivery over Rs 5,000
        </span>
      </p>
    </div>
  );
}
