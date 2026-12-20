import Link from "next/link";
import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/modules/workspace";
import { FEATURE_INFO, FEATURES, PRODUCT_INFO, type Feature } from "@/lib/modules/entitlements";

export const metadata = { title: "Add to your plan — VisionWorkx" };

export default async function UpgradePage(props: { params: Promise<{ slug: string; feature: string }> }) {
  const { slug, feature } = await props.params;
  if (!(FEATURES as readonly string[]).includes(feature)) notFound();
  await requireWorkspace(slug);
  const info = FEATURE_INFO[feature as Feature];
  const product = PRODUCT_INFO[info.product];
  const cta =
    info.product === "hub"
      ? { href: "https://directory.revalorllc.com/get-listed", label: "Get listed on the Hub" }
      : { href: `/workspace/${slug}/billing`, label: "See plans on Billing" };
  return (
    <div className="max-w-2xl rounded-xl border border-gray-200 bg-white p-6" data-testid="upgrade-page">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Not on your plan</p>
      <h1 className="mt-1 text-xl font-bold text-navy-dark">{info.label}</h1>
      <p className="mt-2 text-gray-600">{info.blurb}</p>
      <p className="mt-4 text-sm text-gray-700">
        Part of <strong>{product.name}</strong>, {product.price}.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <a href={cta.href} className="rounded-lg bg-navy-dark px-4 py-2 text-sm font-semibold text-white">
          {cta.label}
        </a>
        <Link href={`/workspace/${slug}/billing`} className="rounded-lg px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100">
          Billing
        </Link>
      </div>
    </div>
  );
}
