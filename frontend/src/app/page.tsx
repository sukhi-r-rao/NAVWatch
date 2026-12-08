import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingLive } from "@/components/landing/LandingLive";
import { snapshot } from "@/lib/snapshot";

/**
 * Landing page (frontend spec 5). First paint comes from snapshot.json; LandingLive then
 * refreshes it from the live API, so every figure is the latest published NAV.
 */
export default function Home() {
  return (
    <>
      <LandingHeader />
      <LandingLive initial={snapshot} />
    </>
  );
}
