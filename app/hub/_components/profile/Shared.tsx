/* eslint-disable @next/next/no-img-element -- listing images are arbitrary https URLs the owner supplies */
import Link from "next/link";
import type { ProfileModel } from "@/lib/hub/profileModel";
import type { HubListingWithCategories } from "@/lib/hub/types";
import { SampleBadge, VeteranBadge } from "../Badges";

export type DesignProps = {
  listing: HubListingWithCategories;
  m: ProfileModel;
  href: (path: string) => string;
};

/** "← Back to Plumbing" link to the listing's category page (or the Hub home). */
export function BackLink({ m, href, className }: { m: ProfileModel; href: DesignProps["href"]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <Link href={m.primary ? href(`/c/${m.primary.slug}`) : href("/")}>← Back to {m.primary ? m.primary.name : "the Hub"}</Link>
    </nav>
  );
}

export function Badges({ listing }: { listing: HubListingWithCategories }) {
  if (!listing.veteran_owned && !listing.is_sample) return null;
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {listing.veteran_owned && <VeteranBadge />}
      {listing.is_sample && <SampleBadge />}
    </div>
  );
}

export function Hours({ m, title = "Hours" }: { m: ProfileModel; title?: string }) {
  if (!m.hoursRows.length) return null;
  return (
    <div className="hub-aside-card">
      <h3>{title}</h3>
      {m.hoursRows.map(([day, text]) => (
        <div key={day} className="hub-hours-row">
          <span>{day}</span>
          <span className={text === "Closed" ? "closed" : undefined}>{text}</span>
        </div>
      ))}
    </div>
  );
}

/** FAQ, testimonials and photos: stored sections every design shows, styled the same way. */
export function ExtraSections({ m, skipGallery = false }: { m: ProfileModel; skipGallery?: boolean }) {
  return (
    <>
      {m.testimonials && (
        <section className="hub-card-white">
          <h2>{m.testimonials.title}</h2>
          <ul className="hub-quotes">
            {m.testimonials.items.map((it, i) => (
              <li key={i}>
                <figure className="hub-quote">
                  <blockquote>“{it.quote}”</blockquote>
                  {it.author && <figcaption>— {it.author}</figcaption>}
                </figure>
              </li>
            ))}
          </ul>
        </section>
      )}
      {m.faq && (
        <section className="hub-card-white">
          <h2>{m.faq.title}</h2>
          <div className="hub-faq">
            {m.faq.items.map((it, i) => (
              <details key={i}>
                <summary>{it.question}</summary>
                <p>{it.answer}</p>
              </details>
            ))}
          </div>
        </section>
      )}
      {!skipGallery && m.gallery.length > 0 && (
        <section className="hub-card-white">
          <h2>{m.galleryTitle}</h2>
          <ul className="hub-photos">
            {m.gallery.map((img, i) => (
              <li key={i}>
                <img src={img.url} alt={img.alt} loading="lazy" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
