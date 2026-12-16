// Small display helpers for Hub listings.

import type { HubListing } from "./types";

/** "tel:" link from a human phone number, or null if it has too few digits. */
export function telHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const plus = phone.trim().startsWith("+");
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return `tel:${plus ? "+" : ""}${digits}`;
}

type AddressParts = Pick<HubListing, "street" | "city" | "region" | "postal_code" | "show_address">;

/** Full address when shown, otherwise just the town — e.g. "Dover, DE". */
export function displayAddress(l: AddressParts): string | null {
  const town = [l.city, [l.region, l.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  if (!l.show_address) return [l.city, l.region].filter(Boolean).join(", ") || null;
  return [l.street, town].filter(Boolean).join(", ") || null;
}

/** Google Maps directions link to the address (or the town if the address is hidden). */
export function directionsHref(l: AddressParts & Pick<HubListing, "business_name">): string | null {
  const where = displayAddress(l);
  if (!where) return null;
  const q = l.show_address ? `${l.business_name}, ${where}` : where;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}

/** Only http(s) URLs are ever rendered as links. */
export function safeHttpUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** "https://www.example.com/path" → "example.com" for link labels. */
export function displayHost(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

const EMAIL = /^[^\s@?&#<>"'%]+@[^\s@?&#<>"'%]+\.[A-Za-z]{2,}$/;

/** "mailto:" link only for a plain address — no ?subject=/&body= smuggled in. */
export function mailtoHref(email: string | null | undefined): string | null {
  const e = (email ?? "").trim();
  return EMAIL.test(e) && e.length <= 254 ? `mailto:${e}` : null;
}
