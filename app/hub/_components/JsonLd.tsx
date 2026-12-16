import { jsonLdScript } from "@/lib/hub/jsonld";

export default function JsonLd({ data }: { data: unknown }) {
  // jsonLdScript escapes "<", so listing text can't break out of the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(data) }} />;
}
