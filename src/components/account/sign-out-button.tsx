import { signOutAction } from "@/app/(shop)/account/actions";

/** Signs out of this browser, or of every device. Works without JavaScript. */
export function SignOutButton({ everywhere = false }: { everywhere?: boolean }) {
  return (
    <form action={signOutAction}>
      {everywhere && <input type="hidden" name="everywhere" value="1" />}
      <button type="submit" className="label inline-flex min-h-11 items-center border border-ink px-6 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper">
        {everywhere ? "Sign out on every device" : "Sign out"}
      </button>
    </form>
  );
}
