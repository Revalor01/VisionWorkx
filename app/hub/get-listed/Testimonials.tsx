import { TESTIMONIALS, visibleTestimonials, type Testimonial } from "@/lib/hub/testimonials";

/** Stays hidden while there is no approved quote. */
export default function Testimonials({ items = TESTIMONIALS }: { items?: Testimonial[] }) {
  const quotes = visibleTestimonials(items);
  if (!quotes.length) return null;
  return (
    <div className="gl-quotes" data-testid="gl-quotes">
      <h3>From businesses on Revalor Hub</h3>
      {quotes.map((t) => (
        <figure key={t.business}>
          <blockquote>“{t.quote}”</blockquote>
          <figcaption>{t.name}, {t.business}</figcaption>
        </figure>
      ))}
    </div>
  );
}
