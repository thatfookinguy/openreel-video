import React, { useCallback, useState } from "react";
import { MarketXynHome } from "./MarketXynHome";
import { MarketXynLogo } from "./MarketXynLogo";
import { MX_BRAND, MX_NAV, type MxStudioId } from "./brand";
import "./marketxyn-shell.css";

type RenderFn = () => React.ReactNode;

type Props = {
  initialStudio?: MxStudioId;
  onDeskPrompt?: (text: string, mode: MxStudioId) => void;
  renderEditor?: RenderFn;
  renderAffiliate?: RenderFn;
  renderClips?: RenderFn;
  renderOffers?: RenderFn;
  renderPublish?: RenderFn;
  renderProducts?: RenderFn;
  renderSettings?: RenderFn;
  renderVideo?: RenderFn;
  renderWeb?: RenderFn;
  renderBrand?: RenderFn;
};

const SECTION_ORDER = ["desk", "produce", "grow", "system"] as const;

export function MarketXynShell({
  initialStudio = "home",
  onDeskPrompt,
  renderEditor,
  renderAffiliate,
  renderClips,
  renderOffers,
  renderPublish,
  renderProducts,
  renderSettings,
  renderVideo,
  renderWeb,
  renderBrand,
}: Props) {
  const [studio, setStudio] = useState<MxStudioId>(initialStudio);
  const go = useCallback((id: MxStudioId) => setStudio(id), []);

  const body = (() => {
    switch (studio) {
      case "home":
        return <MarketXynHome onNavigate={go} onDeskPrompt={onDeskPrompt} />;
      case "brand":
        return renderBrand?.() ?? <Placeholder name="Brand kit" />;
      case "affiliate":
        return renderAffiliate?.() ?? <Placeholder name="Ad Pack" />;
      case "clips":
        return renderClips?.() ?? <Placeholder name="Clip pack" />;
      case "offers":
        return renderOffers?.() ?? <Placeholder name="Offer vault" />;
      case "publish":
        return renderPublish?.() ?? <Placeholder name="Publish hub" />;
      case "products":
        return renderProducts?.() ?? <Placeholder name="Digital products" />;
      case "video":
        return renderVideo?.() ?? <Placeholder name="Story & video" />;
      case "web":
        return renderWeb?.() ?? <Placeholder name="Page studio" />;
      case "editor":
        return renderEditor?.() ?? <Placeholder name="Timeline bay" />;
      case "settings":
        return renderSettings?.() ?? <Placeholder name="Control room" />;
      default:
        return <MarketXynHome onNavigate={go} onDeskPrompt={onDeskPrompt} />;
    }
  })();

  return (
    <div className="mx-shell">
      <aside className="mx-rail">
        <div className="mx-rail-brand" onClick={() => go("home")} role="button">
          <MarketXynLogo size={28} />
          <div className="mx-rail-titles">
            <strong>{MX_BRAND.shortName}</strong>
            <span>{MX_BRAND.productLine}</span>
          </div>
        </div>

        {SECTION_ORDER.map((section) => {
          const items = MX_NAV.filter((n) => n.section === section);
          if (!items.length) return null;
          return (
            <div key={section} className="mx-rail-section">
              <div className="mx-rail-section-label">{section}</div>
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={
                    "mx-rail-item" + (studio === item.id ? " active" : "")
                  }
                  onClick={() => go(item.id)}
                  title={item.blurb}
                >
                  <span className="mx-rail-icon">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          );
        })}
      </aside>

      <main className="mx-main">
        <div className="mx-main-inner">{body}</div>
      </main>
    </div>
  );
}

function Placeholder({ name }: { name: string }) {
  return (
    <div className="mx-placeholder">
      <h2>{name}</h2>
      <p>Panel not wired yet in this build.</p>
    </div>
  );
}
