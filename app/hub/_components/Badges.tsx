export function VeteranBadge({ small = false }: { small?: boolean }) {
  return (
    <span className="hub-badge hub-badge-vet" style={small ? undefined : { fontSize: 14, padding: "6px 14px" }}>
      <span aria-hidden>★</span> Veteran-owned
    </span>
  );
}

export function SampleBadge() {
  return (
    <span className="hub-badge hub-badge-sample" title="A sample listing that shows how the Hub works. Not a real business.">
      Sample listing
    </span>
  );
}
