import { Diamond } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button-link";

/** The "This piece has moved on" message, shared by the shop's 404 (inside its header and footer) and the bare root one. */
export function NotFoundMessage() {
  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center animate-fade-up">
      <Diamond className="mx-auto w-12" />
      <p className="label mt-8 text-stone">Error 404</p>
      <h1 className="mt-4 text-balance font-display text-4xl font-light text-ink md:text-5xl">This piece has moved on</h1>
      <p className="mt-4 text-pretty text-sm leading-relaxed text-stone">
        The page you are looking for is not here. It may have sold out, or the link may be out of date.
      </p>
      <div className="mx-auto mt-10 grid max-w-sm grid-cols-2 gap-3 sm:flex sm:max-w-none sm:justify-center">
        <ButtonLink href="/" className="col-span-2">Back to home</ButtonLink>
        <ButtonLink href="/silver" variant="outline" className="max-sm:px-3!">Shop Silver</ButtonLink>
        <ButtonLink href="/fashion" variant="outline" className="max-sm:px-3!">Shop Fashion</ButtonLink>
      </div>
    </div>
  );
}
