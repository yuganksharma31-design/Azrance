import React from "react";
import { notFound } from "next/navigation";

const POLICIES: Record<string, { title: string; subtitle: string; sections: { heading: string; body: string }[] }> = {
  refund: {
    title: "Returns & Refund Policy",
    subtitle: "Extracted from AZRANCE Official Return Policy",
    sections: [
      {
        heading: "Eligibility for Returns",
        body: "You may initiate a return within 5 days of receiving your order. The fragrance must be in its original, unopened, and unused condition, with the packaging intact. Returns apply only to purchases made directly on the official AZRANCE website. Products are not eligible for return solely on the basis of not liking the fragrance. If claiming a mismatch with the referred perfume, the original invoice and present possession of the referred perfume will be required.",
      },
      {
        heading: "Non-Returnable Items",
        body: "8ml perfumes, which are paid testers, are non-returnable. Any items that are not in their original condition, used, opened, damaged, or missing packaging are not eligible for returns.",
      },
      {
        heading: "Return & Refund Process",
        body: "Contact shab@azrance.com or +91 7208381956 within the 5-day window with your order number and reason. Once approved, securely pack the fragrance in original packaging. Refunds are processed to the original payment method within 10–15 business days after inspection. Direct exchanges are not offered.",
      },
    ],
  },
  shipping: {
    title: "Shipping Policy",
    subtitle: "Editable Storefront Policy (Original Shopify /policies/shipping-policy returned 404)",
    sections: [
      {
        heading: "Dispatch & Courier Compliance",
        body: "Orders are dispatched from our Malad West, Mumbai atelier (Pincode 400095). Because fine perfumes contain alcohol-based formulations, AZRANCE ships exclusively via Shiprocket-approved surface/dangerous-goods compliant courier partners.",
      },
      {
        heading: "Shipping Charges & Delivery Time",
        body: "Orders of ₹999 and above qualify for complimentary insured shipping across serviceable Indian pincodes. Standard flat shipping below ₹999 is ₹79 (or courier-calculated rate). Cash on Delivery carries a ₹49 COD handling fee where pincode serviceability permits.",
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    subtitle: "AZRANCE Data & Privacy Notice",
    sections: [
      {
        heading: "Personal Information We Collect",
        body: "AZRANCE collects contact details (name, billing/shipping address, phone, email), transaction details, and usage data solely to fulfill orders, verify Razorpay payments, coordinate Shiprocket deliveries, and provide customer support.",
      },
      {
        heading: "Privacy Contact",
        body: "For privacy inquiries or data rights requests, contact azimshaikh9987@gmail.com or shab@azrance.com.",
      },
    ],
  },
  terms: {
    title: "Terms & Conditions",
    subtitle: "Editable Storefront Policy (Original Shopify /policies/terms-of-service returned 404)",
    sections: [
      {
        heading: "Use of Platform & Orders",
        body: "All orders placed on AZRANCE are subject to inventory availability, pincode courier serviceability, and server-side payment verification. All prices are displayed in INR inclusive of applicable GST.",
      },
      {
        heading: "Governing Law",
        body: "These terms are governed by the laws of India with jurisdiction in Mumbai, Maharashtra.",
      },
    ],
  },
};

export default async function PolicyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const pol = POLICIES[slug];
  if (!pol) notFound();

  return (
    <div className="pt-32 pb-24 bg-obsidian min-h-screen text-ivory">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="border-b border-gold/20 pb-6 space-y-2">
          <p className="text-xs tracking-[0.28em] uppercase text-gold">{pol.subtitle}</p>
          <h1 className="font-serif text-4xl sm:text-5xl">{pol.title}</h1>
        </div>
        <div className="space-y-8">
          {pol.sections.map((s) => (
            <section key={s.heading} className="p-6 bg-onyx border border-white/10 space-y-3">
              <h2 className="font-serif text-2xl text-gold">{s.heading}</h2>
              <p className="text-sm text-ivory/80 leading-relaxed">{s.body}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
