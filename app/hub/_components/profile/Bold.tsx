import { BoltIcon, PhoneIcon } from "../Icons";
import { BackLink, Badges, ExtraSections, Hours, type DesignProps } from "./Shared";

/** Bold (trades): copper hero with big call button, facts strip, service cards, photo and call panel. */
export default function Bold({ listing, m, href }: DesignProps) {
  const facts = [
    { k: "Based in", v: [listing.city, listing.region].filter(Boolean).join(", ") },
    { k: "Open", v: m.hoursSummary },
    { k: "Serves", v: listing.service_area.join(", ") },
    { k: "Website", v: m.websiteLabel ?? "", link: m.website },
  ].filter((f) => f.v);
  const photo = m.gallery[0]?.url ?? m.hero;
  const restGallery = m.gallery.length > 1 ? { ...m, gallery: m.gallery.slice(1) } : { ...m, gallery: [] };
  return (
    <div className="hub-biz">
      <section className="hub-bold-hero">
        <svg viewBox="0 0 400 400" className="hub-bold-bolt" aria-hidden="true">
          <path d="M230 20 110 220h90l-30 160 130-220h-95z" fill="#ffffff" />
        </svg>
        <div className="hub-bold-nav">
          <span />
          <BackLink m={m} href={href} />
        </div>
        <div className="hub-wrap-narrow" style={{ paddingTop: 32, position: "relative" }}>
          <div style={{ marginBottom: 20 }}>
            <Badges listing={listing} />
          </div>
          <h1>{listing.business_name}</h1>
          {listing.tagline && <p className="lead">{listing.tagline}</p>}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: listing.tagline ? 0 : 32 }} data-testid="hub-actions">
            {m.tel && (
              <a href={m.tel} className="hub-btn hub-btn-navy hub-btn-pill" style={{ minHeight: 52, fontSize: 16, padding: "0 26px", fontWeight: 700, gap: 10, color: "#fff" }}>
                <PhoneIcon size={18} color="#fff" />
                Call {listing.phone}
              </a>
            )}
            {m.directions && (
              <a href={m.directions} target="_blank" rel="noopener noreferrer" className="hub-btn hub-btn-white hub-btn-pill" style={{ minHeight: 52, fontSize: 16, padding: "0 24px", fontWeight: 700, color: "var(--copper-dark)" }}>
                Get directions
              </a>
            )}
            {m.website && (
              <a href={m.website} target="_blank" rel="noopener noreferrer nofollow" className="hub-btn hub-btn-outline-light hub-btn-pill" style={{ minHeight: 52, padding: "0 24px", color: "#fff" }}>
                Visit {m.websiteLabel}
              </a>
            )}
          </div>
        </div>
      </section>

      {facts.length > 0 && (
        <section className="hub-pad">
          <div className="hub-bold-facts">
            {facts.map((f) => (
              <div key={f.k}>
                <span className="k">{f.k}</span>
                <strong>{f.link ? <a href={f.link} target="_blank" rel="noopener noreferrer nofollow">{f.v}</a> : f.v}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="hub-pad" style={{ padding: "56px max(5vw,16px)" }}>
        <div className="hub-wrap-narrow">
          {listing.about && (
            <div style={{ marginBottom: 40, maxWidth: 760 }}>
              <h2 className="hub-h2" style={{ marginBottom: 14 }}>About</h2>
              <p className="hub-prose">{listing.about}</p>
            </div>
          )}
          {m.services.length > 0 && (
            <>
              <h2 className="hub-h2" style={{ marginBottom: 20 }}>{m.servicesTitle === "Services" ? "What we do" : m.servicesTitle}</h2>
              <ul className="hub-bold-services">
                {m.services.map((s, i) => (
                  <li key={i}>
                    <div className="hub-bold-service">
                      <span className="i">
                        <BoltIcon />
                      </span>
                      <h3>{s.name}</h3>
                      {s.description && <p>{s.description}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      <section className="hub-pad" style={{ paddingBottom: 56 }}>
        <div className="hub-bold-cta">
          {photo && <div className="photo" role="img" aria-label={`${listing.business_name}`} style={{ backgroundImage: `url("${photo}")` }} />}
          <div className="panel" style={photo ? undefined : { gridColumn: "1 / -1" }}>
            <h2>{m.cta?.title ?? `Need ${listing.business_name}?`}</h2>
            <p>{m.cta?.text || (m.hoursSummary ? `Open ${m.hoursSummary}.` : "Call for a quote.")}</p>
            {m.tel && (
              <a href={m.tel} className="hub-btn hub-btn-copper hub-btn-pill" style={{ alignSelf: "start", minHeight: 52, padding: "0 26px", fontWeight: 700 }}>
                {m.cta?.buttonLabel ?? "Call"} {listing.phone}
              </a>
            )}
          </div>
        </div>
      </section>

      <section className="hub-pad" style={{ background: "var(--sand)", padding: "48px max(5vw,16px) 56px" }}>
        <div className="hub-wrap-narrow" style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <ExtraSections m={restGallery} />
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
