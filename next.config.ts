import type { NextConfig } from "next"

const previewOrigin = process.env.DEV_PREVIEW_URL ? new URL(process.env.DEV_PREVIEW_URL) : null

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  logging: {
    serverFunctions: false,
    incomingRequests: { ignore: [/^\/auth\/(?:callback|confirm)(?:[/?]|$)/, /[?&](?:convite|token|token_hash|code)=/] },
  },
  allowedDevOrigins: ["127.0.0.1", ...(previewOrigin ? [previewOrigin.hostname] : [])],
  experimental: { serverActions: {
    bodySizeLimit: "256kb",
    ...(previewOrigin ? { allowedOrigins: [previewOrigin.host] } : {}),
  } },
  async headers() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseOrigin = supabaseUrl ? new URL(supabaseUrl).origin : ""
    const scriptPolicy = process.env.NODE_ENV === "development"
      ? "'self' 'unsafe-inline' 'unsafe-eval'"
      : "'self' 'unsafe-inline'"
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "X-Frame-Options", value: "DENY" },
        {
          key: "Content-Security-Policy",
          value: [
            "default-src 'self'",
            "base-uri 'self'",
            "object-src 'none'",
            "frame-ancestors 'none'",
            "form-action 'self'",
            `script-src ${scriptPolicy}`,
            "style-src 'self' 'unsafe-inline'",
            "font-src 'self'",
            "img-src 'self' data: blob: https:",
            `connect-src 'self' ${supabaseOrigin}`.trim(),
          ].join("; "),
        },
        ...(process.env.VERCEL_ENV === "production"
          ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
          : []),
      ],
    }, {
      source: "/portal/:path*",
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }]
  },
}

export default nextConfig
