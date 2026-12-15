"use client";

import React, { useState } from "react";
import { Mail, MapPin, Phone } from "lucide-react";
import { apiFetch } from "@/lib/api";

export default function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ message: string }>("/contact", {
        method: "POST",
        body: JSON.stringify({ name, email, phone, message }),
      });
      setStatusMsg(res.message);
      setName("");
      setEmail("");
      setPhone("");
      setMessage("");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not send message");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pt-32 pb-24 bg-obsidian min-h-screen text-ivory">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-5 space-y-6">
          <p className="text-xs tracking-[0.3em] uppercase text-gold">Client Concierge</p>
          <h1 className="font-serif text-5xl">Get in Touch</h1>
          <p className="text-sm text-muted leading-relaxed">
            Questions about fragrance notes, order tracking, corporate gifting, or returns? Reach
            our Mumbai concierge Monday – Saturday, 10:00 AM – 10:00 PM.
          </p>
          <div className="space-y-4 pt-4 text-sm">
            <p className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-gold mt-1 shrink-0" />
              <span>AZRANCE, Malad West, Mumbai, Maharashtra – 400095, India</span>
            </p>
            <p className="flex items-center gap-3">
              <Phone className="w-4 h-4 text-gold shrink-0" />
              <a href="tel:+917208381956" className="hover:text-gold">
                +91 7208381956
              </a>
            </p>
            <p className="flex items-center gap-3">
              <Mail className="w-4 h-4 text-gold shrink-0" />
              <a href="mailto:shab@azrance.com" className="hover:text-gold">
                shab@azrance.com
              </a>
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 p-8 bg-onyx border border-gold/25 space-y-4"
        >
          <h2 className="font-serif text-3xl">Send a Message</h2>
          <input
            type="text"
            required
            placeholder="Name *"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
          />
          <input
            type="email"
            required
            placeholder="Email *"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
          />
          <input
            type="tel"
            placeholder="Phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
          />
          <textarea
            required
            rows={5}
            placeholder="Comment / Inquiry *"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full bg-charcoal border border-white/15 px-4 py-3 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="bg-gold text-obsidian px-8 py-3.5 text-xs tracking-luxury uppercase font-semibold hover:bg-gold-light disabled:opacity-60"
          >
            {busy ? "Sending..." : "Submit"}
          </button>
          {statusMsg && <p className="text-xs text-gold pt-2">{statusMsg}</p>}
        </form>
      </div>
    </div>
  );
}
