export function VeteranBadge({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-amber-100 font-medium text-amber-900 ring-1 ring-amber-300 ${
        small ? "px-2 py-0.5 text-xs" : "px-3 py-1 text-sm"
      }`}
    >
      <span aria-hidden>★</span> Veteran-owned
    </span>
  );
}

export function SampleBadge() {
  return (
    <span
      className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-300"
      title="A sample listing that shows how the Hub works. Not a real business."
    >
      Sample listing
    </span>
  );
}
