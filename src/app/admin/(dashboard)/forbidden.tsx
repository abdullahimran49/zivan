import Link from "next/link";

export default function Forbidden() {
  return (
    <div className="max-w-md py-10">
      <h1 className="font-display text-3xl">Not available for your role</h1>
      <p className="mt-3 text-sm text-stone">Ask the store owner if you need access to this page.</p>
      <Link href="/admin" className="mt-6 inline-block text-sm underline underline-offset-4">Back to the dashboard</Link>
    </div>
  );
}
