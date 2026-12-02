import Link from "next/link";
import type { ComponentProps } from "react";

type Variant = "solid" | "outline" | "light" | "text";

const styles: Record<Variant, string> = {
  solid: "bg-ink text-paper hover:bg-ink-soft",
  outline: "border border-ink text-ink hover:bg-ink hover:text-paper",
  light: "bg-paper text-ink hover:bg-ivory",
  text: "px-0 text-ink underline decoration-gold decoration-1 underline-offset-[6px] hover:decoration-ink",
};

export function ButtonLink({
  variant = "solid",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  const base = variant === "text" ? "label inline-flex items-center py-2" : "label inline-flex min-h-12 items-center justify-center whitespace-nowrap px-8";
  return <Link className={`${base} transition-colors duration-300 ${styles[variant]} ${className}`} {...props} />;
}
