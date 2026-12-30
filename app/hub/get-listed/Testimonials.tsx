import { TESTIMONIALS, visibleTestimonials, type Testimonial } from "@/lib/hub/testimonials";

/** Stays hidden while there is no approved quote. */
export default function Testimonials({ items = TESTIMONIALS }: { items?: Testimonial[] }) {
  const quotes = visibleTestimonials(items);
  if (!quotes.length) return null;
  return (
    <div className="gl-quotes" data-testid="gl-quotes">
      <h3>What Revalor clients say</h3>
      {quotes.map((t) => (
        <figure key={t.name}>
          <div className="gl-stars" role="img" aria-label="5 out of 5 stars">★★★★★</div>
          <blockquote>“{t.quote}”</blockquote>
          <figcaption>{t.name} · {t.date}</figcaption>
        </figure>
      ))}
      <p className="gl-quotes-source"><a href="https://revalorllc.com/#reviews" target="_blank" rel="noopener noreferrer">Reviews from revalorllc.com</a></p>
    </div>
  );
}
