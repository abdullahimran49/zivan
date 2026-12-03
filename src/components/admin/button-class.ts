/** Button styles for the staff dashboard. A plain module, so server and client components can both use it. */
const buttons = {
  solid: "bg-ink text-paper hover:bg-ink-soft disabled:bg-mist disabled:text-stone",
  outline: "border border-ink text-ink hover:bg-ink hover:text-paper disabled:border-line disabled:text-stone disabled:hover:bg-transparent",
  danger: "border border-alert text-alert hover:bg-alert hover:text-paper disabled:opacity-50",
} as const;

export type ButtonVariant = keyof typeof buttons;

export function buttonClass(variant: ButtonVariant = "solid", className = "") {
  return `label inline-flex min-h-11 items-center justify-center gap-2 px-6 transition-colors duration-300 disabled:cursor-not-allowed ${buttons[variant]} ${className}`;
}
