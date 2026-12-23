import type { Metadata } from "next";
import { hubSignInUrl } from "@/lib/hub/config";
import { getCategories } from "@/lib/hub/data";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import JoinClient from "./JoinClient";

export const metadata: Metadata = {
  title: "Get listed free",
  description: "Create a free Revalor Hub listing for your local business. No credit card. We review every listing before it goes live.",
  alternates: { canonical: hubUrl("/join") },
};

export default async function JoinPage() {
  const href = await hubLinker();
  let categories: { slug: string; name: string }[] = [];
  try {
    categories = (await getCategories()).map((c) => ({ slug: c.slug, name: c.name }));
  } catch {
    // The form still works without the list: the owner picks a category in their dashboard.
  }
  return (
    <>
      <section className="h2-hero h2-hero-slim" aria-labelledby="join-title">
        <div className="h2-wrap h2-two h2-join-grid">
          <div>
            <p className="h2-kicker">Free listing</p>
            <h1 id="join-title" className="h2-h1">Get your business listed free.</h1>
            <p className="h2-lede">Create your account in a minute. No credit card and no plan to choose.</p>
            <ol className="h2-join-steps">
              <li><strong>Create your free account.</strong> Just the basics below.</li>
              <li><strong>Complete your profile.</strong> We email you a link to your listing editor.</li>
              <li><strong>Submit for review.</strong> We check it against our Terms and email you when it’s live.</li>
            </ol>
            <p className="h2-fine">Want a website built for you instead? <a href={href("/pricing")}>See plans and pricing</a>.</p>
          </div>
          <JoinClient
            categories={categories}
            signInHref={hubSignInUrl()}
            legal={{ terms: href("/terms"), privacy: href("/privacy"), prohibited: href("/prohibited-businesses") }}
          />
        </div>
      </section>
    </>
  );
}
