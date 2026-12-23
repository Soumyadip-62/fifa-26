/** @type {import('next').NextConfig} */

// The API origin is baked in at build time via NEXT_PUBLIC_API_BASE_URL;
// fall back to the deployed Render API so connect-src stays tight.
function apiOrigin() {
  try {
    return new URL(
      process.env.NEXT_PUBLIC_API_BASE_URL ??
        "https://fifa26-api.onrender.com",
    ).origin;
  } catch {
    return "https://fifa26-api.onrender.com";
  }
}

const isProduction = process.env.NODE_ENV === "production";

// External origins the app actually uses:
// - checkout.razorpay.com: Razorpay Standard Checkout script + iframe
// - api/lumberjack.razorpay.com: checkout XHR/telemetry
// - fcmregistrations/firebaseinstallations.googleapis.com: Firebase
//   Cloud Messaging token registration
// - images: team/player/news artwork comes from several CDNs via the
//   API (TheSportsDB, flagcdn, ...), so img-src allows https broadly.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://checkout.razorpay.com${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin()} https://api.razorpay.com https://lumberjack.razorpay.com https://fcmregistrations.googleapis.com https://firebaseinstallations.googleapis.com`,
  "frame-src https://checkout.razorpay.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.razorpay.com",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig = {
  allowedDevOrigins: [
    "http://localhost:3000",
    "http://localhost:3001",
    "https://r2.thesportsdb.com",
    "https://fifa26-api.onrender.com/",
    "http://192.168.10.83:14000",
  ],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        // The Firebase messaging service worker importScripts() from
        // gstatic; a page CSP on that response would block it, so it
        // gets only the non-CSP headers below.
        source: "/((?!firebase-messaging-sw\\.js$).*)",
        headers: securityHeaders,
      },
      {
        source: "/firebase-messaging-sw.js",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
    ];
  },
};

export default nextConfig;
