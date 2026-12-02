/**
 * Placeholders shaped like the final layout, shown for an instant during client navigation
 * while the route's URL-specific content streams in. They match real dimensions to avoid layout shift.
 */
const block = "bg-mist motion-safe:animate-pulse";

export function ListingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading products">
      <div className="bg-ivory">
        <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-5 md:px-10 md:pb-12 md:pt-6">
          <div className={`h-4 w-40 ${block}`} />
          <div className={`mt-8 h-10 w-64 md:mt-12 md:h-14 md:w-96 ${block}`} />
          <div className={`mt-4 h-4 w-72 ${block}`} />
        </div>
      </div>
      <div className="border-b border-line">
        <div className="mx-auto flex max-w-[1440px] gap-2 overflow-hidden px-4 py-4 md:px-10">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={`h-10 w-24 shrink-0 rounded-full ${block}`} />
          ))}
        </div>
      </div>
      <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 md:px-10 lg:pt-10">
        <div className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 md:gap-x-6 lg:ml-[276px]">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i}>
              <div className={`aspect-[4/5] ${block}`} />
              <div className={`mt-3 h-4 w-3/4 ${block}`} />
              <div className={`mt-2 h-3 w-1/2 ${block}`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ProductSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading product" className="mx-auto max-w-[1440px] md:px-10">
      <div className="px-4 py-4 md:px-0 md:py-5">
        <div className={`h-4 w-56 ${block}`} />
      </div>
      <div className="lg:grid lg:grid-cols-[1.35fr_1fr] lg:gap-14 xl:gap-20">
        <div className="lg:grid lg:grid-cols-2 lg:gap-2">
          <div className={`aspect-square lg:aspect-[4/5] ${block}`} />
          <div className={`hidden aspect-[4/5] lg:block ${block}`} />
        </div>
        <div className="px-4 pt-7 md:px-0 lg:pt-0">
          <div className={`h-3 w-24 ${block}`} />
          <div className={`mt-4 h-10 w-4/5 ${block}`} />
          <div className={`mt-3 h-4 w-1/2 ${block}`} />
          <div className={`mt-8 h-6 w-28 ${block}`} />
          <div className={`mt-8 h-13 w-full ${block}`} />
        </div>
      </div>
    </div>
  );
}
