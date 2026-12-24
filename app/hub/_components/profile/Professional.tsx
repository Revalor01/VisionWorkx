import { CheckIcon } from "../Icons";
import { BackLink, ExtraSections, Hours, type DesignProps } from "./Shared";

/** Professional (services, consultants): calm hero with portrait, facts row, "How we help" list, contact panel. */
export default function Professional({ listing, m, href }: DesignProps) {
  const town = [listing.city, listing.region].filter(Boolean).join(", ");
  const facts = [
    { k: "Category", v: m.primary?.name ?? "" },
    { k: "Based in", v: town },
    { k: "Serves", v: listing.service_area.join(", ") },
    { k: "Website", v: m.websiteLabel ?? "", link: m.website },
  ].filter((f) => f.v);
  return (
    <div className="hub-biz">
      <div className="hub-pad">
        <div className="hub-wrap-narrow" style={{ paddingTop: 20 }}>
          <BackLink m={m} href={href} className="hub-crumbs" />
        </div>
      </div>
      <section className="hub-pro-hero" style={{ paddingTop: 32 }}>
        <div className="hub-pro-hero-in">
          <div className="hub-pro-copy">
            {(listing.veteran_owned || listing.is_sample) && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {listing.veteran_owned && <span className="hub-pro-pill">★ Veteran-owned{town ? ` · ${town}` : ""}</span>}
                {listing.is_sample && <span className="hub-badge hub-badge-sample">Sample listing</span>}
              </div>
            )}
            <h1>{listing.business_name}</h1>
            {listing.tagline && <p className="lead">{listing.tagline}</p>}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 32 }} data-testid="hub-actions">
              {m.tel && (
                <a href={m.tel} className="hub-btn hub-btn-navy" style={{ minHeight: 52 }}>
                  Call {listing.phone}
                </a>
              )}
              {m.directions && (
                <a href={m.directions} target="_blank" rel="noopener noreferrer" className="hub-btn hub-btn-outline" style={{ minHeight: 52 }}>
                  Get directions
                </a>
              )}
              {m.website && (
                <a href={m.website} target="_blank" rel="noopener noreferrer nofollow" className="hub-btn hub-btn-outline" style={{ minHeight: 52 }}>
                  Visit {m.websiteLabel}
                </a>
              )}
            </div>
          </div>
          {m.hero && <div className="hub-pro-photo" role="img" aria-label={listing.business_name} style={{ backgroundImage: `url("${m.hero}")` }} />}
        </div>
      </section>

      {facts.length > 0 && (
        <section className="hub-pad">
          <div className="hub-pro-facts">
            {facts.map((f) => (
              <div key={f.k}>
                <span className="k">{f.k}</span>
                <strong>{f.link ? <a href={f.link} target="_blank" rel="noopener noreferrer nofollow">{f.v}</a> : f.v}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {(m.services.length > 0 || listing.about) && (
        <section className="hub-pad" style={{ padding: "52px max(5vw,16px)" }}>
          {listing.about && (
            <div className="hub-pro-help" style={{ marginBottom: m.services.length ? 44 : 0 }}>
              <h2>About</h2>
              <p className="hub-prose" style={{ flex: "999 1 560px" }}>{listing.about}</p>
            </div>
          )}
          {m.services.length > 0 && (
            <div className="hub-pro-help">
              <h2>{m.servicesTitle === "Services" ? "How we help" : m.servicesTitle}</h2>
              <ul className="hub-pro-list">
                {m.services.map((s, i) => (
                  <li key={i} className="hub-pro-item">
                    <span className="tick">
                      <CheckIcon size={18} width={2.6} />
                    </span>
                    <div>
                      <h3>{s.name}</h3>
                      {s.description && <p>{s.description}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section className="hub-pad" style={{ paddingBottom: 56 }}>
        <div className="hub-pro-cta">
          <div>
            <h2>{m.cta?.title ?? `Talk to ${listing.business_name}`}</h2>
            <p>{m.cta?.text || m.hoursSummary || "Get in touch today."}</p>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {m.tel && (
              <a href={m.tel} className="hub-btn hub-btn-copper" style={{ minHeight: 50 }}>
                {m.cta?.buttonLabel ?? "Call now"}
              </a>
            )}
            {m.directions && (
              <a href={m.directions} target="_blank" rel="noopener noreferrer" className="hub-btn hub-btn-outline-light" style={{ minHeight: 50 }}>
                Get directions
              </a>
            )}
          </div>
        </div>
      </section>

      <section className="hub-pad" style={{ background: "var(--sand)", padding: "44px max(5vw,16px) 56px" }}>
        <div className="hub-wrap-narrow" style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <ExtraSections m={m} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Hours m={m} />
            {m.address && (
              <div className="hub-aside-card">
                <h3>{listing.show_address ? "Address" : "Based in"}</h3>
                <p style={{ color: "#46526f", fontSize: 15 }}>{m.address}</p>
              </div>
            )}
            {m.mailto && (
              <div className="hub-aside-card">
                <h3>Email</h3>
                <a href={m.mailto} style={{ overflowWrap: "anywhere" }}>{listing.email}</a>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
