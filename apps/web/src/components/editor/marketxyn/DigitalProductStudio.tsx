import React, { useCallback, useEffect, useState } from "react";

type ProductKind = "coloring" | "guide" | "checklist" | "workbook";

type Outline = {
  title: string;
  kind: ProductKind;
  pages: { num: number; title: string; notes: string }[];
  cover: string;
  blurb: string;
};

function buildOutline(brief: string, kind: ProductKind, pageCount: number): Outline {
  const title =
    brief.trim().slice(0, 60) ||
    (kind === "coloring" ? "My Coloring Book" : "Creator Guide");
  const pages = Array.from({ length: pageCount }, (_, i) => {
    const n = i + 1;
    if (kind === "coloring") {
      return {
        num: n,
        title: n === 1 ? "Cover scene" : `Scene ${n - 1}`,
        notes: n === 1 ? "Bold line art, title space" : "Simple shapes, kid-friendly",
      };
    }
    if (kind === "checklist") {
      return {
        num: n,
        title: `Checklist block ${n}`,
        notes: "5–7 actionable items + checkbox space",
      };
    }
    return {
      num: n,
      title: n === 1 ? "Introduction" : `Section ${n - 1}`,
      notes: "Short teaching block + one exercise",
    };
  });
  return {
    title,
    kind,
    pages,
    cover: `Clean cover for “${title}” — high contrast, readable title, niche cue.`,
    blurb: `A ${kind} built from your brief: ${brief.slice(0, 120)}${brief.length > 120 ? "…" : ""}`,
  };
}

export function DigitalProductStudio() {
  const [brief, setBrief] = useState("");
  const [kind, setKind] = useState<ProductKind>("coloring");
  const [pageCount, setPageCount] = useState(12);
  const [outline, setOutline] = useState<Outline | null>(null);

  useEffect(() => {
    try {
      const t = sessionStorage.getItem("mx_desk_prompt") || "";
      if (t && !brief) setBrief(t);
    } catch {
      /* ignore */
    }
  }, [brief]);

  const generate = useCallback(() => {
    setOutline(buildOutline(brief, kind, pageCount));
  }, [brief, kind, pageCount]);

  const copyOutline = () => {
    if (!outline) return;
    const lines = [
      `# ${outline.title}`,
      outline.blurb,
      "",
      "## Cover",
      outline.cover,
      "",
      "## Pages",
      ...outline.pages.map((p) => `${p.num}. ${p.title} — ${p.notes}`),
    ];
    void navigator.clipboard?.writeText(lines.join("\n"));
  };

  return (
    <div className="mx-studio">
      <header className="mx-studio-head">
        <div>
          <h1>Digital products</h1>
          <p className="mx-studio-sub">
            Brief → coloring book / guide / checklist outline. Export-ready structure for KDP or Gumroad.
          </p>
        </div>
      </header>

      <section className="mx-studio-form">
        <label>
          Brief
          <textarea
            rows={3}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="e.g. Ocean animals coloring book for ages 4–8, 12 pages"
          />
        </label>
        <div className="mx-form-row">
          <label>
            Type
            <select value={kind} onChange={(e) => setKind(e.target.value as ProductKind)}>
              <option value="coloring">Coloring book</option>
              <option value="guide">Guide / ebook</option>
              <option value="checklist">Checklist pack</option>
              <option value="workbook">Workbook</option>
            </select>
          </label>
          <label>
            Pages
            <input
              type="number"
              min={4}
              max={40}
              value={pageCount}
              onChange={(e) => setPageCount(Number(e.target.value) || 12)}
            />
          </label>
        </div>
        <div className="mx-desk-actions">
          <button
            type="button"
            className="mx-btn primary"
            disabled={!brief.trim()}
            onClick={generate}
          >
            Build outline
          </button>
          {outline && (
            <button type="button" className="mx-btn ghost" onClick={copyOutline}>
              Copy outline
            </button>
          )}
        </div>
      </section>

      {outline && (
        <section className="mx-outline">
          <h2>{outline.title}</h2>
          <p className="mx-notes">{outline.blurb}</p>
          <h3>Cover</h3>
          <p>{outline.cover}</p>
          <h3>Pages</h3>
          <ol className="mx-page-list">
            {outline.pages.map((p) => (
              <li key={p.num}>
                <strong>{p.title}</strong>
                <span>{p.notes}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <style>{`
        .mx-studio { max-width: 720px; }
        .mx-studio-head h1 { margin: 0 0 4px; font-size: 22px; }
        .mx-studio-sub { margin: 0 0 20px; color: var(--mx-muted); font-size: 13px; line-height: 1.45; }
        .mx-studio-form { background: var(--mx-panel); border: 1px solid var(--mx-line); border-radius: var(--mx-radius); padding: 16px; display: flex; flex-direction: column; gap: 12px; margin-bottom: 20px; }
        .mx-studio-form label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--mx-muted); }
        .mx-studio-form input, .mx-studio-form select, .mx-studio-form textarea {
          border-radius: 10px; border: 1px solid var(--mx-line); background: var(--mx-bg);
          color: var(--mx-text); padding: 10px 12px; font: inherit; font-size: 14px;
        }
        .mx-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .mx-outline { background: var(--mx-panel); border: 1px solid var(--mx-line); border-radius: var(--mx-radius); padding: 16px 18px; }
        .mx-outline h2 { margin: 0 0 8px; font-size: 18px; }
        .mx-outline h3 { margin: 16px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--mx-muted); }
        .mx-notes { color: var(--mx-muted); font-size: 13px; }
        .mx-page-list { margin: 0; padding-left: 18px; }
        .mx-page-list li { margin-bottom: 8px; font-size: 13px; }
        .mx-page-list li span { display: block; color: var(--mx-muted); font-size: 12px; }
        @media (max-width: 600px) { .mx-form-row { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
