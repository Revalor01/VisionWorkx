// One-line quotes from free-listing businesses, shown on /hub/get-listed.
// Add a quote only when the owner has approved it, word for word. Never invent one.
export interface Testimonial { quote: string; name: string; business: string; approved: boolean }

export const TESTIMONIALS: Testimonial[] = [];

export const visibleTestimonials = (items: Testimonial[]) => items.filter((t) => t.approved);
