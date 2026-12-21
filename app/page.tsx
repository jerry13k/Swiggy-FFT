import { loadAllChatPlaces, loadStats } from "@/lib/data";
import { getPublicConfig, getRuntimeServerEnv } from "@/lib/env";
import { enrichPlacesWithSwiggy } from "@/lib/swiggy";
import { loadSwiggyDiscovery, loadSwiggySnapshot } from "@/lib/swiggy/snapshot";
import { FexiExplorer } from "@/components/FexiExplorer";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const pub = getPublicConfig();
  const srv = getRuntimeServerEnv();
  const rawPlaces = loadAllChatPlaces();
  const places = await enrichPlacesWithSwiggy(rawPlaces, srv.swiggyMode);
  const stats = loadStats();
  const snapshot = srv.swiggyMode === "snapshot" ? loadSwiggySnapshot() : null;
  const discovery = srv.swiggyMode === "snapshot" ? loadSwiggyDiscovery() : null;

  return (
    <FexiExplorer
      initialPlaces={places}
      stats={stats}
      mapStyleUrl={pub.mapStyleUrl}
      centerLat={pub.cityCenterLat}
      centerLng={pub.cityCenterLng}
      swiggyMode={srv.swiggyMode}
      swiggyCoverage={snapshot?.coverage ?? []}
      swiggyDiscovery={discovery?.items ?? []}
      hasOrsKey={srv.hasOrsKey}
      isDev={process.env.NODE_ENV !== "production"}
    />
  );
}
