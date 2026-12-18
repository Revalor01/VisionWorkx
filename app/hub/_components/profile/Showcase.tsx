import { BackLink, Badges, ExtraSections, type DesignProps } from "./Shared";

/** Showcase (food, retail): photo mosaic, big title, favourites, and a live "open now" side card. */
export default function Showcase({ listing, m, href }: DesignProps) {
  const photos = [m.hero, ...m.gallery.map((g) => g.url)].filter((u): u is string => !!u).slice(0, 5);
  const tags = listing.categories.map((c) => c.name);
  return (
    <div className="hub-biz">
      <div className="hub-pad" style={{ paddingTop: 16 }}>
        <div className="hub-wrap">
          <BackLink m={m} href={href} className="hub-crumbs" />
        </div>
      </div>
      {photos.length > 0 && (
        <section className="hub-pad" style={{ paddingTop: 12 }}>
          <div className={`hub-mosaic${photos.length === 1 ? " one" : ""}`}>
            {photos.map((u, i) => (
              <div key={i} className={i === 0 ? "main" : undefined} role="img" aria-label={i === 0 ? listing.business_name : ""} aria-hidden={i === 0 ? undefined : true} style={{ backgroundImage: `url("${u}")` }} />
            ))}
          </div>
        </section>
      )}
      <section className="hub-pad">
        <div className="hub-show-body">
          <main className="hub-show-main">
            <p className="hub-show-kicker">{[m.primary?.name, [listing.city, listing.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</p>
            <h1>{listing.business_name}</h1>
            {listing.tagline && <p className="hub-show-tagline">{listing.tagline}</p>}
            <div style={{ marginTop: 16 }}>
              <Badges listing={listing} />
            </div>
            {tags.length > 0 && (
              <div className="hub-show-tags">
                {tags.map((t) => (
                  <span key={t} className="hub-chip">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <div className="hub-stack">
              {listing.about && (
                <section>
                  <h2 className="s">About</h2>
                  <p className="hub-prose">{listing.about}</p>
                </section>
              )}
              {m.services.length > 0 && (
                <section>
                  <h2 className="s">{m.servicesTitle === "Services" ? "Customer favorites" : m.servicesTitle}</h2>
                  <ul className="hub-show-items">
                    {m.services.map((s, i) => (
                      <li key={i}>
                        <div className="hub-show-item">
                          <strong>{s.name}</strong>
                          {s.description && <p>{s.description}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <ExtraSections m={m} skipGallery={photos.length > 1} />
            </div>
          </main>
          <aside className="hub-show-aside">
            {m.open && (
              <div className={`hub-open${m.open.state === "open" ? " open" : ""}`} data-testid="hub-open-state">
                <span className="dot" aria-hidden />
                <strong>{m.open.label}</strong>
                {m.open.detail && <span>· {m.open.detail}</span>}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="hub-actions">
              {m.tel && (
                <a href={m.tel} className="hub-btn hub-btn-navy">
                  Call {listing.phone}
                </a>
              )}
              {m.directions && (
                <a href={m.directions} target="_blank" rel="noopener noreferrer" className="hub-btn hub-btn-copper">
                  Get directions
                </a>
              )}
              {m.website && (
                <a href={m.website} target="_blank" rel="noopener noreferrer nofollow" className="hub-btn hub-btn-outline">
                  Visit {m.websiteLabel}
                </a>
              )}
            </div>
            {m.address && (
              <div style={{ borderTop: "1px solid #eef1f6", paddingTop: 16, fontSize: 15, color: "#46526f" }}>
                <strong style={{ display: "block", color: "#0b1f4b", marginBottom: 4 }}>{listing.show_address ? "Address" : "Based in"}</strong>
                {m.address}
              </div>
            )}
            {m.mailto && (
              <div style={{ fontSize: 15 }}>
                <strong style={{ display: "block", color: "#0b1f4b", marginBottom: 4 }}>Email</strong>
                <a href={m.mailto} style={{ overflowWrap: "anywhere" }}>{listing.email}</a>
              </div>
            )}
            {m.hoursRows.length > 0 && (
              <div style={{ fontSize: 15 }}>
                <strong style={{ display: "block", color: "#0b1f4b", marginBottom: 6 }}>Hours</strong>
                {m.hoursRows.map(([day, text]) => (
                  <div key={day} className="hub-hours-row" style={{ borderBottom: 0, padding: "4px 0" }}>
                    <span>{day}</span>
                    <span className={text === "Closed" ? "closed" : undefined}>{text}</span>
                  </div>
                ))}
              </div>
            )}
            {listing.service_area.length > 0 && (
              <div style={{ fontSize: 15 }}>
                <strong style={{ display: "block", color: "#0b1f4b", marginBottom: 4 }}>Serves</strong>
                {listing.service_area.join(", ")}
              </div>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
