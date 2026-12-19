import Link from "next/link";
import { CURRENT, LEGAL_PATHS, LEGAL_TITLES, legalText, legalVersions, type LegalKind } from "@/lib/hub/legal";
import { renderLegal } from "@/lib/hub/legal/render";
import { hubLinker } from "@/lib/hub/request";

/** One legal document at one version: table of contents, the exact published text, and other versions. */
export default async function LegalDoc({ kind, version }: { kind: LegalKind; version: string }) {
  const text = legalText(kind, version);
  if (!text) return null;
  const href = await hubLinker();
  const { html, toc } = renderLegal(text);
  const current = version === CURRENT[kind];
  const versions = legalVersions(kind);
  return (
    <div className="hub-pad lg">
      <div className="hub-wrap lg-wrap">
        {!current ? (
          <p className="lg-old" role="note">
            This is an earlier version ({version}). <Link href={href(LEGAL_PATHS[kind])}>Read the current {LEGAL_TITLES[kind]}</Link>.
          </p>
        ) : null}
        {toc.length > 1 ? (
          <nav className="lg-toc" aria-label="Contents">
            <strong>Contents</strong>
            <ol>
              {toc.map((t) => (
                <li key={t.id}><a href={`#${t.id}`}>{t.title}</a></li>
              ))}
            </ol>
          </nav>
        ) : null}
        <article className="lg-body" data-testid="legal-body" dangerouslySetInnerHTML={{ __html: html }} />
        {versions.length > 1 ? (
          <p className="lg-versions">
            Other versions:{" "}
            {versions.filter((v) => v !== version).map((v, i) => (
              <span key={v}>{i ? ", " : ""}<Link href={href(`${LEGAL_PATHS[kind]}/${v}`)}>{v}</Link></span>
            ))}
          </p>
        ) : null}
      </div>
    </div>
  );
}
