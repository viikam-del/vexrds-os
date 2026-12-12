import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Company OS — VEXRDS Operations",
    short_name: "Company OS",
    description:
      "Unified industrial printing sales, field service engineering, and management platform.",
    start_url: "/service/my-day",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f172a",
  };
}
