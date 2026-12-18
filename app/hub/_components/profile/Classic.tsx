/* eslint-disable @next/next/no-img-element -- listing images are arbitrary https URLs the owner supplies */
import { monogram } from "@/lib/hub/design";
import { CheckIcon } from "../Icons";
import { BackLink, Badges, ExtraSections, Hours, type DesignProps } from "./Shared";

/** Classic: cover photo, logo, About, Services, Photos, call card and hours. Default for any category. */
export default function Classic({ listing, m, href }: DesignProps) {
  return (
    <div className="hub-classic hub-pad">
      <div className="hub-wrap-narrow">
        <BackLink m={m} href={href} className="" />
        {m.hero && <img src={m.hero} alt="" className="hub-classic-cover" />}
        <div className={`hub-classic-title${m.hero ? "" : " nocover"}`}>
          <div className={`hub-classic-logo${m.logo ? "" : " mono"}`}>
            {m.logo ? <img src={m.logo} alt={`${listing.business_name} logo`} /> : <span aria-hidden>{monogram(listing.business_name)}</span>}
          </div>
          <div className="hub-classic-name">
            <Badges listing={listing} />
            <h1 style={{ marginTop: 8 }}>{listing.business_name}</h1>
            <p style={{ marginTop: 6, color: "#5a6684" }}>
              {listing.tagline ? `${listing.tagline} · ` : ""}
              {[m.primary?.name, m.address].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="hub-classic-body">
          <div className="hub-classic-main">
            {listing.about && (
              <section className="hub-card-white">
                <h2>About</h2>
                <p className="hub-prose">{listing.about}</p>
              </section>
            )}
            {m.services.length > 0 && (
              <section className="hub-card-white">
                <h2>{m.servicesTitle}</h2>
                <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 12, listStyle: "none", margin: 0, padding: 0 }}>
                  {m.services.map((s, i) => (
                    <li key={i} className="hub-check-item" style={{ alignItems: "flex-start" }}>
                      <span style={{ marginTop: 2 }}>
                        <CheckIcon />
                      </span>
                      <span>
                        <span style={{ fontWeight: 500 }}>{s.name}</span>
                        {s.description && <span style={{ display: "block", color: "#5a6684", fontSize: 14 }}>{s.description}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <ExtraSections m={m} />
          </div>
          <aside className="hub-classic-aside">
            {(m.tel || m.directions || m.website || m.mailto) && (
              <div className="hub-callbox" data-testid="hub-actions">
                {listing.phone && (
                  <>
                    <span className="k">Call now</span>
                    <span className="num">{listing.phone}</span>
                  </>
                )}
                {m.tel && (
                  <a href={m.tel} className="hub-btn hub-btn-copper">
                    Call now
                  </a>
                )}
                {m.directions && (
                  <a href={m.directions} target="_blank" rel="noopener noreferrer" className="hub-btn hub-btn-outline-light">
                    Get directions
                  </a>
                )}
                {m.website && (
                  <a href={m.website} target="_blank" rel="noopener noreferrer nofollow" className="link">
                    Visit {m.websiteLabel} →
                  </a>
                )}
                {m.mailto && (
                  <a href={m.mailto} className="link" style={{ overflowWrap: "anywhere" }}>
                    {listing.email}
                  </a>
                )}
              </div>
            )}
            <Hours m={m} />
            {listing.service_area.length > 0 && (
              <div className="hub-aside-card">
                <h3>Service area</h3>
                <p style={{ color: "#46526f", fontSize: 15 }}>{listing.service_area.join(", ")}</p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
