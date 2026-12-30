import type { MetadataRoute } from "next";

/** For "Add to Home screen" on a phone. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PostOne",
    short_name: "PostOne",
    start_url: "/app",
    display: "standalone",
    background_color: "#f5f4f8",
    theme_color: "#7c3aed",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      // Android cuts its own shape out of this one, so the logo is smaller and the colour goes to the edge.
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
