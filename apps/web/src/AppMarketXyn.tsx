/**
 * MarketXyn Studios — single product shell.
 * OpenReel timeline lives only inside Timeline bay.
 */
import React, { lazy, Suspense, useCallback, useState } from "react";
import { MarketXynShell } from "./components/marketxyn/MarketXynShell";
import { MarketXynBootSplash } from "./components/marketxyn/MarketXynBootSplash";
import { TimelineBaySkeleton } from "./components/marketxyn/TimelineBaySkeleton";
import type { MarketXynRouteId } from "./components/marketxyn/brand";

const OpenReelApp = lazy(() => import("./App").then((m) => ({ default: m.default })));

export default function AppMarketXyn() {
  const [booted, setBooted] = useState(false);
  const [route, setRoute] = useState<MarketXynRouteId>("desk");

  const onBootDone = useCallback(() => setBooted(true), []);

  if (!booted) {
    return <MarketXynBootSplash onDone={onBootDone} />;
  }

  return (
    <MarketXynShell route={route} onRouteChange={setRoute}>
      {route === "timeline" ? (
        <Suspense fallback={<TimelineBaySkeleton />}>
          <OpenReelApp />
        </Suspense>
      ) : null}
    </MarketXynShell>
  );
}
