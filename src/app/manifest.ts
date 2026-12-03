import type { MetadataRoute } from "next";
import { brandConfig } from "@/config";
import { DEFAULT_DESCRIPTION } from "@/lib/seo";

export default function manifest(): MetadataRoute.Manifest {
  return { name: brandConfig.name, short_name: "ENITIN", description: DEFAULT_DESCRIPTION, start_url: "/", display: "standalone", background_color: "#FFFFFF", theme_color: "#C9A227", categories: ["food", "shopping"] };
}
