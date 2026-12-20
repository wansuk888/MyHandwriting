import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    resolveAlias: {
      module: {
        browser: "./src/modules/text/node-module-browser-shim.ts",
      },
    },
  },
};

export default nextConfig;
