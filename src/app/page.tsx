import { Demo } from "@/components/demo";
import siteData from "@/generated/site-data.json";
import type { SiteData } from "@/site/site";

export default function HomePage() {
  return <Demo data={siteData as unknown as SiteData} />;
}
