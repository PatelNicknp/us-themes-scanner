import type { NextConfig } from "next";

/** Project site on GitHub Pages: https://patelnicknp.github.io/us-themes-scanner-site/ */
export const siteBasePath = "/us-themes-scanner-site";

const nextConfig: NextConfig = {
  output: "export",
  basePath: siteBasePath,
  assetPrefix: siteBasePath,
  // GitHub Pages serves a folder's index.html. Trailing slashes make /risk/ and
  // /theme/<id>/ real files instead of extension-less routes.
  trailingSlash: true,
  devIndicators: false,
  images: { unoptimized: true },
};

export default nextConfig;
