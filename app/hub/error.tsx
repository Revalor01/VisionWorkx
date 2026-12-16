"use client";

export default function HubError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold text-navy-dark">Something went wrong</h1>
      <p className="mt-2 text-slate-600">We couldn&apos;t load the directory just now. Please try again.</p>
      <button onClick={reset} className="mt-6 rounded-lg bg-navy px-5 py-2 font-semibold text-white hover:bg-navy-dark">
        Try again
      </button>
    </div>
  );
}
