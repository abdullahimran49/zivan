import Image from "next/image";

/** The ZIVAN wordmark. Raster extract until the client supplies the SVG master. */
export function Wordmark({ className = "", white = false, priority = false }: { className?: string; white?: boolean; priority?: boolean }) {
  return (
    <Image
      src={white ? "/brand/zivan-wordmark-white.png" : "/brand/zivan-wordmark.png"}
      alt="ZIVAN"
      width={620}
      height={139}
      priority={priority}
      sizes="132px"
      className={`h-auto ${className}`}
    />
  );
}

export function Diamond({ className = "" }: { className?: string }) {
  return <Image src="/brand/zivan-diamond.png" alt="" width={174} height={116} sizes="64px" className={`h-auto ${className}`} />;
}
