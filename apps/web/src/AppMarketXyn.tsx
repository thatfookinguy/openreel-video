/**
 * MarketXyn Studios — single product shell.
 * OpenReel timeline lives only inside Timeline bay.
 * User brands (logos/clips) live in Brand kit — separate from product chrome.
 */
import React, { lazy, Suspense, useCallback, useState } from "react";
import { MarketXynShell } from "./components/marketxyn/MarketXynShell";
import { MarketXynBootSplash } from "./components/marketxyn/MarketXynBootSplash";
import { TimelineBaySkeleton } from "./components/marketxyn/TimelineBaySkeleton";
import type { MxStudioId } from "./components/marketxyn/brand";
import { AdPackStudio } from "./components/editor/marketxyn/AdPackStudio";
import { AffiliateStudioPanel } from "./components/editor/marketxyn/AffiliateStudioPanel";
import { ClipPackStudio } from "./components/editor/marketxyn/ClipPackStudio";
import { PublishHub } from "./components/editor/marketxyn/PublishHub";
import { StoryScriptStudio } from "./components/editor/marketxyn/StoryScriptStudio";
import { LandingOutlineStudio } from "./components/editor/marketxyn/LandingOutlineStudio";
import { DigitalProductStudio } from "./components/editor/marketxyn/DigitalProductStudio";
import { BrandStudio } from "./components/editor/marketxyn/BrandStudio";

const OpenReelApp = lazy(() => import("./App"));

function TimelineBay() {
  return (
    <Suspense fallback={<TimelineBaySkeleton />}>
      <div style={{ height: "100%", minHeight: "100%" }}>
        <OpenReelApp />
      </div>
    </Suspense>
  );
}

function SettingsPanel() {
  const [engineUrl, setEngineUrl] = useState(
    () =>
      (typeof window !== "undefined" && localStorage.getItem("mx_engine_url")) ||
      "http://127.0.0.1:8741",
  );
  return (
    <div style={{ maxWidth: 520 }}>
      <h2 style={{ marginTop: 0 }}>Control room</h2>
      <p style={{ color: "var(--mx-muted)", fontSize: 13, lineHeight: 1.5 }}>
        Engine powers clips and jobs. OpenRouter powers Operator + Clip Pack AI
        via the API server. Your customer brands live under Brand kit.
      </p>
      <label style={{ display: "block", fontSize: 12, marginTop: 16 }}>
        MarketXyn Engine URL
        <input
          style={{
            display: "block",
            width: "100%",
            minHeight: 40,
            marginTop: 6,
            borderRadius: 10,
            border: "1px solid var(--mx-line, #333)",
            background: "var(--mx-panel, #121826)",
            color: "inherit",
            padding: "0 10px",
          }}
          value={engineUrl}
          onChange={(e) => setEngineUrl(e.target.value)}
          onBlur={() => {
            localStorage.setItem("mx_engine_url", engineUrl);
          }}
        />
      </label>
      <p style={{ fontSize: 12, color: "var(--mx-muted)", marginTop: 12 }}>
        Default <code>http://127.0.0.1:8741</code>
      </p>
    </div>
  );
}

export default function AppMarketXyn() {
  const [booting, setBooting] = useState(true);
  const onDeskPrompt = useCallback((text: string, mode: MxStudioId) => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("mx_desk_prompt", text);
      sessionStorage.setItem("mx_desk_mode", mode);
    }
  }, []);

  return (
    <>
      {booting && (
        <MarketXynBootSplash
          minMs={1200}
          onDone={() => setBooting(false)}
          extraTasks={[
            {
              label: "Warming timeline engine…",
              weight: 4,
              run: async () => {
                await import("./App");
              },
            },
          ]}
        />
      )}
      <MarketXynShell
        initialStudio="home"
        onDeskPrompt={onDeskPrompt}
        renderEditor={() => <TimelineBay />}
        renderAffiliate={() => <AdPackStudio />}
        renderClips={() => <ClipPackStudio />}
        renderOffers={() => <AffiliateStudioPanel />}
        renderPublish={() => <PublishHub />}
        renderProducts={() => <DigitalProductStudio />}
        renderSettings={() => <SettingsPanel />}
        renderVideo={() => <StoryScriptStudio />}
        renderWeb={() => <LandingOutlineStudio />}
        renderBrand={() => <BrandStudio />}
      />
    </>
  );
}
