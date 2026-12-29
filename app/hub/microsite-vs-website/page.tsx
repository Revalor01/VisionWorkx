import type { Metadata } from "next";
import Link from "next/link";
import { hubLinker } from "@/lib/hub/request";
import { hubUrl } from "@/lib/hub/host";
import { COMPARE_SOURCES, FIT_NO, FIT_YES, STATS, WHATS, costBars, tableRows } from "@/lib/hub/compare";
import { usd } from "@/lib/hub/getListed";
import CostBars from "./CostBars";

export const metadata: Metadata = {
  title: "Microsite or full website?",
  description: "Get your business online for a fraction of what a full website costs. See the costs side by side.",
  alternates: { canonical: hubUrl("/microsite-vs-website") },
};

export default async function MicrositeVsWebsitePage() {
  const href = await hubLinker();
  const [hub, freelancer] = costBars(1);
  const rows = tableRows();
  return (
    <div className="mv">
      <section className="mv-hero hub-pad">
        <div className="hub-wrap">
          <Link href={href("/get-listed")} className="mv-link">See plans →</Link>
          <p className="mv-kicker">Microsite or full website?</p>
          <h1>Get your business online for a fraction of what a full website costs.</h1>
          <p className="mv-lede">Most local customers search online before they call. A microsite gives them what they’re looking for, in one page, built and hosted for you.</p>
          <div className="mv-cta">
            <Link href={`${href("/get-listed")}?plan=page`} className="hub-btn hub-btn-copper hub-btn-pill">Start my microsite</Link>
            <a href="#costs" className="hub-btn hub-btn-outline-light hub-btn-pill">Compare the costs</a>
          </div>
          <div className="mv-compare">
            <div><span>Hub Page microsite</span><strong data-testid="mv-hero-hub">{usd(hub.total)}</strong><em>your whole first year</em></div>
            <div><span>Full website from a freelancer</span><strong>{usd(freelancer.total)}+</strong><em>first year, at the low end</em></div>
          </div>
          <p className="mv-fine">Hub Page: {usd(hub.total / 12)} × 12, no setup fee. Freelancer: lowest published build price ({usd(1500)}) plus the lowest maintenance ({usd(30)}/mo). Sources below.</p>
        </div>
      </section>

      <section className="hub-pad mv-sec">
        <div className="hub-wrap mv-two">
          <div>
            <h2>What is a microsite?</h2>
            <p className="hub-sub">A microsite is a small, focused website, one or two pages, that answers the questions customers actually have before they call you. It has its own web address, works on any phone, and is linked from your Revalor Hub listing.</p>
            <ul className="mv-whats">
              {WHATS.map((w) => (
                <li key={w.t}><strong>{w.t}</strong><span>{w.d}</span></li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="hub-pad mv-sec mv-alt">
        <div className="hub-wrap">
          <h2>If customers can’t find you online, they find someone else.</h2>
          <p className="hub-sub">What recent consumer surveys show about how people pick a local business.</p>
          <div className="mv-stats">
            {STATS.map((s) => (
              <div key={s.n} className="mv-stat"><strong>{s.n}</strong><p>{s.t}</p><small>{s.src}</small></div>
            ))}
          </div>
        </div>
      </section>

      <section id="costs" className="hub-pad mv-sec">
        <div className="hub-wrap">
          <h2>What it really costs</h2>
          <p className="hub-sub">Build plus upkeep. For full websites we used the lowest published prices, so the real gap is usually bigger.</p>
          <CostBars />
        </div>
      </section>

      <section className="hub-pad mv-sec mv-alt">
        <div className="hub-wrap">
          <h2>Side by side</h2>
          <div className="mv-table-wrap">
            <table className="mv-table">
              <thead><tr><th scope="col"><span className="sr">Feature</span></th><th scope="col">Revalor Hub microsite</th><th scope="col">Full custom website</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.k}><th scope="row">{r.k}</th><td>{r.a}</td><td>{r.b}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="hub-pad mv-sec">
        <div className="hub-wrap mv-fit">
          <div className="mv-yes">
            <h3>A microsite is right if you…</h3>
            <ul>{FIT_YES.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <div className="mv-no">
            <h3>A full website makes more sense if you…</h3>
            <ul>{FIT_NO.map((x) => <li key={x}>{x}</li>)}</ul>
            <p>Need that? <a href="https://revalorllc.com">Revalor Consulting</a> builds full custom sites. Many businesses start with a microsite and grow into one.</p>
          </div>
        </div>
      </section>

      <section className="hub-pad" style={{ paddingBottom: 72 }}>
        <div className="hub-owners">
          <div>
            <h2>Get found this month, not next year.</h2>
            <p>Pick a plan and template, send us your details, and we build it for you.</p>
          </div>
          <Link href={href("/get-listed")} className="hub-btn hub-btn-pill btn">See plans and get started</Link>
        </div>
        <div className="hub-wrap"><p className="mv-sources"><strong>Sources.</strong> {COMPARE_SOURCES}</p></div>
      </section>
    </div>
  );
}
