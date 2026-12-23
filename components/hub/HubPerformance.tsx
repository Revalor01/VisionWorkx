import type { ListingTotals } from "@/lib/hub/eventsServer";

/** Owner's "Listing performance" card: real counts only, with what they mean. */
export default function HubPerformance({ totals, hasWebsite }: { totals: ListingTotals; hasWebsite: boolean }) {
  const tiles: [string, number][] = [
    ["Profile views", totals.views],
    ["Call taps", totals.calls],
    ["Directions taps", totals.directions],
    ...(hasWebsite ? ([["Website clicks", totals.website]] as [string, number][]) : []),
  ];
  return (
    <section className="mb-6 max-w-3xl rounded-xl border border-gray-200 bg-white p-5" data-testid="hub-performance">
      <h2 className="text-lg font-bold text-navy-dark">Listing performance</h2>
      <p className="mt-1 text-sm text-gray-600">Last 30 days on Revalor Hub.</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([label, n]) => (
          <div key={label} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
            <dd className="text-2xl font-bold text-navy-dark">{n.toLocaleString()}</dd>
            <dt className="mt-0.5 text-sm text-gray-600">{label}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-gray-500">
        Counted since December 2026. These are views and taps, not unique people, and we don&apos;t count search engines or bots. We don&apos;t
        track who your visitors are.
      </p>
    </section>
  );
}
