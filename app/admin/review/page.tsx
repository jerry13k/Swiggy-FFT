import { notFound } from "next/navigation";
import { loadReviewQueue } from "@/lib/data";
import { getPublicConfig } from "@/lib/env";
import { ReviewQueueClient } from "@/components/ReviewQueueClient";

export const dynamic = "force-dynamic";

export default function ReviewQueuePage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  const queue = loadReviewQueue();
  const pub = getPublicConfig();

  return (
    <ReviewQueueClient
      initialQueue={queue}
      mapStyleUrl={pub.mapStyleUrl}
      centerLat={pub.cityCenterLat}
      centerLng={pub.cityCenterLng}
    />
  );
}
