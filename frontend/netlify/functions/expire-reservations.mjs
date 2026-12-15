// Netlify Scheduled Function: runs every 15 minutes to release expired unpaid inventory reservations.
export const config = {
  schedule: "*/15 * * * *",
};

export default async function handler() {
  const baseUrl = (process.env.URL || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const cronSecret = process.env.CRON_SECRET || "";

  if (!baseUrl || !cronSecret) {
    console.log("Skipping scheduled reservation expiry: URL or CRON_SECRET not set.");
    return new Response(JSON.stringify({ skipped: true }), { status: 200 });
  }

  const res = await fetch(`${baseUrl}/api/v1/cron/expire-reservations`, {
    method: "POST",
    headers: {
      "x-cron-secret": cronSecret,
    },
  });

  const body = await res.text();
  return new Response(body, { status: res.status });
}
