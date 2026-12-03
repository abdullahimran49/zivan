import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // forbidden() for staff pages a role may not open (renders src/app/admin/forbidden.tsx).
  // Photos are downscaled in the browser before upload (src/components/admin/photo-manager.tsx), so one
  // photo stays well under Vercel's 4.5 MB request limit.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: "4mb" } },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
