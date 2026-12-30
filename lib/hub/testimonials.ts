// Client reviews shown on /hub/get-listed, copied word for word from https://revalorllc.com/#reviews (all 5 stars).
// Add one only when the owner has approved it and it is published there. Never invent or reword one.
export interface Testimonial { quote: string; name: string; date: string; approved: boolean }

export const TESTIMONIALS: Testimonial[] = [
  { name: "Derek W.", date: "December 15, 2026", approved: true, quote: "Revalor provided a professional and distinct logo for my business. They listened to my input and worked with me thru every iteration of the design process. Revalor added insight and inspiration to create an outstanding logo. Thank you!" },
  { name: "Juan J.", date: "November 26, 2026", approved: true, quote: "I used Revalor’s Consulting service to tailor my resume for a new position. It was a quick turnaround to receive the updated document, and the package didn’t just include a new resume; but it also gave a breakdown of what was changed and why. Revalor has been a major milestone in my personal development, thank you Revalor consulting!" },
  { name: "Mark McDonald", date: "November 26, 2026", approved: true, quote: "Revalor was awesome. They found the gaps in the multiple business software platforms we use. They built an interface linking all of them. Now we’ve become much more efficient and it’s given us so much time back. Thank you, Revalor, for making us much more productive." },
];

export const visibleTestimonials = (items: Testimonial[]) => items.filter((t) => t.approved);
