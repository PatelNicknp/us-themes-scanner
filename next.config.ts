import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // The morning job commits data/*.json. Keep those files in the server bundle
  // so a host such as Vercel can read the latest scan.
  outputFileTracingIncludes: {
    "/*": ["./data/**/*"],
    "/theme/*": ["./data/**/*"],
    "/settings": ["./data/**/*"],
    "/risk": ["./data/**/*"],
  },
};

export default nextConfig;
