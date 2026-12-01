// Vercel supplies the IP-country header. Do not cache a user's location decision.
export default function jurisdiction(req, res) {
 res.setHeader("Cache-Control", "private, no-store, max-age=0");
 res.setHeader("Vercel-CDN-Cache-Control", "no-store");
 res.setHeader("Content-Type", "application/json");
 if (req.method !== "GET") { res.setHeader("Allow", "GET"); res.statusCode = 405; res.end(JSON.stringify({ error: "Method not allowed" })); return; }
 const value = req.headers["x-vercel-ip-country"];
 const country = typeof value === "string" && /^[a-z]{2}$/i.test(value) ? value.toUpperCase() : null;
 // In Vercel production the platform always sets this header. Without a usable value the location is unknown,
 // which is not the same as "not restricted": say so and let the client refuse to proceed. Elsewhere (preview,
 // vercel dev, tests) there may be no geolocation at all, so a missing value keeps reporting "not restricted".
 if (country === null && process.env.VERCEL_ENV === "production") { res.statusCode = 200; res.end(JSON.stringify({ country: null, restricted: null, unknown: true })); return; }
 // US is always restricted. Operators can configure additional ISO country codes.
 const restrictedCountries = new Set(["US", ...(process.env.RESTRICTED_COUNTRIES ?? "").split(",").map(c => c.trim().toUpperCase()).filter(c => /^[A-Z]{2}$/.test(c))]);
 res.statusCode = 200;
 res.end(JSON.stringify({ country, restricted: country !== null && restrictedCountries.has(country) }));
};
