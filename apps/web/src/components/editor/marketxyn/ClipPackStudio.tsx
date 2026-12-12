import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { extractUrl } from "../../marketxyn/brand";
import {
  createClipJob,
  getJob,
  videoUrlForJob,
  type JobStatus,
} from "../../lib/mx-engine/client";
import {
  clipsOf,
  getActiveBrand,
  type BrandKit,
} from "../../lib/brand/store";

const PREFILL_KEY = "mx_desk_prompt";

type Step = "brief" | "idea" | "sources" | "job";

type FitResult = {
  fits: boolean;
  score: number;
  reasons: string[];
  gaps: string[];
  refinedIdea: string;
  backend?: string;
};

type SourceHit = {
  id: string;
  title: string;
  url: string;
  why: string;
  durationHint?: string;
};

function splitLines(text: string): string[] {
  return text
    .split(/\r?\n|,|;|\u2022|\t/)
    .map((s) => s.replace(/^[-*\d.)\s]+/, "").trim())
    .filter(Boolean);
}

function operatorUrl(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:8787/operator";
  return (
    localStorage.getItem("mx_operator_url") ||
    "http://127.0.0.1:8787/operator"
  );
}

async function askAi(
  prompt: string,
): Promise<{ reply: string; backend?: string } | null> {
  try {
    const res = await fetch(operatorUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: prompt, history: [] }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      reply?: string;
      meta?: { backend?: string };
    };
    const reply = (data.reply || "").trim();
    if (!reply) return null;
    return { reply, backend: data.meta?.backend };
  } catch {
    return null;
  }
}

function localCheckFit(
  idea: string,
  lookingFor: string[],
  notAccepted: string[],
): FitResult {
  const ideaL = idea.toLowerCase();
  const hits: string[] = [];
  const gaps: string[] = [];
  const violations: string[] = [];

  for (const req of lookingFor) {
    const key = req.toLowerCase();
    const words = key.split(/\s+/).filter((w) => w.length > 2);
    const matched =
      ideaL.includes(key) || words.some((w) => ideaL.includes(w));
    if (matched) hits.push(req);
    else gaps.push(req);
  }
  for (const ban of notAccepted) {
    const key = ban.toLowerCase();
    const words = key.split(/\s+/).filter((w) => w.length > 2);
    if (ideaL.includes(key) || words.some((w) => ideaL.includes(w))) {
      violations.push(ban);
    }
  }

  const reqScore =
    lookingFor.length === 0
      ? 70
      : Math.round((hits.length / Math.max(lookingFor.length, 1)) * 100);
  const score = Math.max(0, Math.min(100, reqScore - violations.length * 25));
  const fits = score >= 55 && violations.length === 0;

  const reasons: string[] = [];
  if (hits.length) reasons.push(`Covers: ${hits.join("; ")}`);
  if (violations.length)
    reasons.push(`Conflicts with not-accepted: ${violations.join("; ")}`);
  if (!lookingFor.length && !notAccepted.length)
    reasons.push(
      "No brief constraints — paste requirements or set Brand kit defaults.",
    );

  let refinedIdea = idea.trim();
  if (gaps.length)
    refinedIdea += `\n\n[Add to cover brief: ${gaps.slice(0, 4).join("; ")}]`;
  if (violations.length)
    refinedIdea += `\n\n[Remove / avoid: ${violations.join("; ")}]`;

  return { fits, score, reasons, gaps, refinedIdea, backend: "local" };
}

function localInventIdea(
  lookingFor: string[],
  notAccepted: string[],
  topic: string,
  brandName?: string,
): string {
  const want = lookingFor.length
    ? lookingFor.slice(0, 5).join(", ")
    : "strong hook, clear payoff, mobile-first";
  const avoid = notAccepted.length
    ? `Avoid: ${notAccepted.slice(0, 5).join(", ")}.`
    : "Avoid cluttered text and weak openers.";
  const seed = topic.trim() || brandName || "this niche";
  return [
    `Concept: 3-beat short about ${seed}${brandName ? ` for ${brandName}` : ""}.`,
    `Open on the pain in under 2s, then one proof moment, end on a single CTA.`,
    `Must feel: ${want}.`,
    avoid,
    `Format: vertical 9:16, captions safe, 15–35s.`,
  ].join(" ");
}

function parseFitFromAi(reply: string, idea: string): FitResult | null {
  try {
    const start = reply.indexOf("{");
    const end = reply.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const j = JSON.parse(reply.slice(start, end + 1)) as {
        fits?: boolean;
        score?: number;
        reasons?: string[];
        gaps?: string[];
        refinedIdea?: string;
        refined_idea?: string;
      };
      if (typeof j.score === "number" || typeof j.fits === "boolean") {
        return {
          fits: Boolean(j.fits ?? (j.score ?? 0) >= 55),
          score: Math.max(0, Math.min(100, Number(j.score ?? 50))),
          reasons: Array.isArray(j.reasons)
            ? j.reasons.map(String)
            : [reply.slice(0, 280)],
          gaps: Array.isArray(j.gaps) ? j.gaps.map(String) : [],
          refinedIdea: String(j.refinedIdea || j.refined_idea || idea),
          backend: "openrouter",
        };
      }
    }
  } catch {
    /* fall through */
  }
  return null;
}

function suggestSources(
  idea: string,
  lookingFor: string[],
  sourceUrl: string,
  brand: BrandKit | null,
): SourceHit[] {
  const tag = lookingFor[0] || "highlight";
  const base = sourceUrl.trim();
  const hits: SourceHit[] = [];

  if (base) {
    hits.push({
      id: "src-primary",
      title: "Your source",
      url: base,
      why: "Primary input — pull hooks and proof beats from here.",
      durationHint: "full",
    });
  }

  const brandClips = clipsOf(brand);
  for (const c of brandClips.slice(0, 4)) {
    hits.push({
      id: `brand-${c.id}`,
      title: `Brand clip: ${c.name}`,
      url: c.src.startsWith("data:") ? c.src : c.src,
      why: `${brand?.name || "Brand"} library clip — use for product / logo moments.`,
      durationHint: "brand",
    });
  }

  hits.push(
    {
      id: "src-broll",
      title: `B-roll for “${tag}”`,
      url:
        base && !base.startsWith("blob:")
          ? base
          : "https://www.youtube.com/results?search_query=" +
            encodeURIComponent(`${tag} b-roll`),
      why: `Material that matches “${tag}” for intercuts.`,
      durationHint: "5–15s",
    },
    {
      id: "src-hook",
      title: "Hook references",
      url:
        "https://www.youtube.com/results?search_query=" +
        encodeURIComponent((idea || tag).slice(0, 48) + " short"),
      why: "Pacing / opener references that fit the brief.",
      durationHint: "refs",
    },
  );
  return hits;
}

async function pasteInto(setter: (v: string) => void, current: string) {
  try {
    const text = await navigator.clipboard.readText();
    if (!text?.trim()) return;
    setter(current.trim() ? current.trim() + "\n" + text.trim() : text.trim());
  } catch {
    /* clipboard blocked */
  }
}

export function ClipPackStudio() {
  const [step, setStep] = useState<Step>("brief");
  const [videoUrl, setVideoUrl] = useState("");
  const [uploadName, setUploadName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [brand, setBrand] = useState<BrandKit | null>(() => getActiveBrand());
  const [lookingFor, setLookingFor] = useState("");
  const [notAccepted, setNotAccepted] = useState("");
  const [notes, setNotes] = useState("");
  const [platform, setPlatform] = useState("shorts");
  const [targetSeconds, setTargetSeconds] = useState(30);
  const [maxClips, setMaxClips] = useState(5);

  const [idea, setIdea] = useState("");
  const [fit, setFit] = useState<FitResult | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const [sources, setSources] = useState<SourceHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);
  const brandPrefillDone = useRef(false);

  const reqList = useMemo(() => splitLines(lookingFor), [lookingFor]);
  const banList = useMemo(() => splitLines(notAccepted), [notAccepted]);

  useEffect(() => {
    const active = getActiveBrand();
    setBrand(active);

    if (!brandPrefillDone.current && active) {
      brandPrefillDone.current = true;
      if (active.lookingFor) setLookingFor(active.lookingFor);
      if (active.notAccepted) setNotAccepted(active.notAccepted);
      if (active.voice && !notes) {
        setNotes(
          [active.name, active.tagline, active.voice].filter(Boolean).join(" — "),
        );
      }
    }

    try {
      const text = sessionStorage.getItem(PREFILL_KEY) || "";
      const u = extractUrl(text);
      if (u) setVideoUrl(u);
      else if (text && text.length < 200 && !notes) setNotes(text);
    } catch {
      /* ignore */
    }

    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reloadBrandDefaults = () => {
    const active = getActiveBrand();
    setBrand(active);
    if (!active) {
      setAiNote("No active brand — open Brand kit and set one active.");
      return;
    }
    if (active.lookingFor) setLookingFor(active.lookingFor);
    if (active.notAccepted) setNotAccepted(active.notAccepted);
    setNotes(
      [active.name, active.tagline, active.voice].filter(Boolean).join(" — "),
    );
    setAiNote(`Loaded defaults from brand: ${active.name}`);
  };

  const onFile = (file: File | null) => {
    if (!file) return;
    setUploadName(file.name);
    setVideoUrl(URL.createObjectURL(file));
  };

  const generateIdea = async () => {
    setAiBusy(true);
    setAiNote(null);
    setFit(null);
    const topic = notes || uploadName || videoUrl || brand?.name || "the product";
    const prompt = [
      "You are a short-form video creative director for MarketXyn Clip Pack.",
      brand?.name ? `Active brand: ${brand.name}.` : "",
      brand?.voice ? `Brand voice: ${brand.voice}` : "",
      "Write ONE concrete clip concept (4–8 sentences) for a vertical short.",
      "Include: hook, middle proof, CTA, and format notes.",
      "Requirements (MUST cover):",
      reqList.length
        ? reqList.map((r) => `- ${r}`).join("\n")
        : "- strong hook, clear payoff",
      "Not accepted (MUST avoid):",
      banList.length
        ? banList.map((r) => `- ${r}`).join("\n")
        : "- weak intros, cluttered text",
      `Topic / notes: ${topic}`,
      "Reply with the concept only — no JSON, no preamble.",
    ]
      .filter(Boolean)
      .join("\n");

    const ai = await askAi(prompt);
    if (ai?.reply) {
      setIdea(ai.reply);
      setAiNote(`Idea via ${ai.backend || "AI"}`);
    } else {
      setIdea(localInventIdea(reqList, banList, topic, brand?.name));
      setAiNote(
        "AI offline — local idea. Run: OPENROUTER_API_KEY=… node apps/web/server/mx-api-server.mjs",
      );
    }
    setAiBusy(false);
    setStep("idea");
  };

  const runFitCheck = async () => {
    if (!idea.trim()) return;
    setAiBusy(true);
    setAiNote(null);

    const prompt = [
      "You are a brief-compliance checker for short-form clip projects (Clipster-style).",
      brand?.name ? `Brand: ${brand.name}` : "",
      "Score whether the IDEA fits REQUIREMENTS and avoids NOT ACCEPTED.",
      "Return ONLY JSON (no markdown):",
      '{"fits":boolean,"score":0-100,"reasons":["..."],"gaps":["missing requirements"],"refinedIdea":"improved idea text"}',
      "REQUIREMENTS:",
      reqList.length ? reqList.map((r) => `- ${r}`).join("\n") : "(none)",
      "NOT ACCEPTED:",
      banList.length ? banList.map((r) => `- ${r}`).join("\n") : "(none)",
      "IDEA:",
      idea.trim(),
    ]
      .filter(Boolean)
      .join("\n");

    const ai = await askAi(prompt);
    let result: FitResult | null = null;
    if (ai?.reply) {
      result = parseFitFromAi(ai.reply, idea);
      if (result) result.backend = ai.backend || "openrouter";
    }
    if (!result) {
      result = localCheckFit(idea, reqList, banList);
      if (ai?.reply) {
        result.reasons = [ai.reply.slice(0, 400), ...result.reasons];
        result.backend = ai.backend || "openrouter+local";
      }
    }
    setFit(result);
    setAiNote(
      result.backend?.includes("local") && !ai
        ? "Fit-check local (start mx-api-server + OPENROUTER_API_KEY for AI)."
        : `Fit-check via ${result.backend || "AI"}`,
    );
    setAiBusy(false);
    setStep("idea");
  };

  const acceptIdeaAndFind = () => {
    const result = fit || localCheckFit(idea, reqList, banList);
    setFit(result);
    setSources(suggestSources(idea, reqList, videoUrl, brand));
    setStep("sources");
  };

  const startPoll = useCallback((jobId: string) => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(async () => {
      try {
        const j = await getJob(jobId);
        setJob(j);
        if (j.status === "done" || j.status === "error") {
          if (pollRef.current) window.clearInterval(pollRef.current);
          pollRef.current = null;
          setBusy(false);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setBusy(false);
        if (pollRef.current) window.clearInterval(pollRef.current);
      }
    }, 2000);
  }, []);

  const runClipJob = async () => {
    const url = videoUrl.trim();
    if (!url || url.startsWith("blob:")) {
      setError(
        uploadName
          ? "Upload is local only for now — use a public video URL for the engine job."
          : "Add a video URL before starting the clip job.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    setJob(null);
    setStep("job");
    try {
      const { job_id } = await createClipJob({
        url,
        max_clips: maxClips,
        target_seconds: targetSeconds,
        platforms: [platform],
        style: [
          brand?.name ? `brand:${brand.name}` : "",
          idea.slice(0, 240),
          lookingFor ? `want:${lookingFor}` : "",
          notAccepted ? `avoid:${notAccepted}` : "",
        ]
          .filter(Boolean)
          .join(" | "),
      });
      setJob({ id: job_id, status: "queued", progress: 0 });
      startPoll(job_id);
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : String(e)) +
          " — is the engine running? (Control room)",
      );
      setBusy(false);
    }
  };

  return (
    <div className="mx-studio mx-clipster">
      <header className="mx-studio-head">
        <div>
          <h1>Clip pack</h1>
          <p className="mx-studio-sub">
            Brand defaults → paste brief → AI idea + fit → sources → clip.
          </p>
        </div>
        <div className="mx-steps">
          {brand && <span className="mx-badge">Brand: {brand.name}</span>}
          {(["brief", "idea", "sources", "job"] as Step[]).map((s) => (
            <button
              key={s}
              type="button"
              className={"mx-step" + (step === s ? " on" : "")}
              onClick={() => setStep(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </header>

      {step === "brief" && (
        <section className="mx-studio-form">
          <h2 className="mx-section-title">1. Source</h2>
          <label>
            Video / page URL
            <input
              value={videoUrl.startsWith("blob:") ? "" : videoUrl}
              onChange={(e) => {
                setVideoUrl(e.target.value);
                setUploadName(null);
              }}
              placeholder="https://youtube.com/watch?v=…"
            />
          </label>
          <div className="mx-upload-row">
            <input
              ref={fileRef}
              type="file"
              accept="video/*,audio/*"
              hidden
              onChange={(e) => onFile(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              className="mx-btn ghost"
              onClick={() => fileRef.current?.click()}
            >
              Upload video or song
            </button>
            {uploadName && (
              <span className="mx-muted">Selected: {uploadName}</span>
            )}
          </div>

          <h2 className="mx-section-title">2. Brief — brand + paste</h2>
          <div className="mx-desk-actions" style={{ marginBottom: 4 }}>
            <button
              type="button"
              className="mx-btn ghost"
              onClick={reloadBrandDefaults}
            >
              Load active brand defaults
            </button>
          </div>
          <p className="mx-muted">
            {brand
              ? `Using Brand kit “${brand.name}”. Paste more from Clipster anytime.`
              : "No active brand — set one in Brand kit, or paste requirements below."}
          </p>

          <label>
            <span className="mx-label-row">
              Looking for (requirements)
              <button
                type="button"
                className="mx-btn-mini"
                onClick={() => void pasteInto(setLookingFor, lookingFor)}
              >
                Paste
              </button>
            </span>
            <textarea
              rows={5}
              value={lookingFor}
              onChange={(e) => setLookingFor(e.target.value)}
              placeholder={"Paste or type — examples:\nStrong 1s hook\nFace cam or product demo\nBold captions\nUnder 30s\nUpbeat energy"}
            />
          </label>

          <label>
            <span className="mx-label-row">
              Not accepted (exclusions)
              <button
                type="button"
                className="mx-btn-mini"
                onClick={() => void pasteInto(setNotAccepted, notAccepted)}
              >
                Paste
              </button>
            </span>
            <textarea
              rows={5}
              value={notAccepted}
              onChange={(e) => setNotAccepted(e.target.value)}
              placeholder={"Paste or type — examples:\nComic Sans / novelty fonts\nSlow intros\nOther-app watermarks\nUnlicensed music\nHorizontal-only"}
            />
          </label>

          <label>
            Extra notes / topic
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Audience, product, campaign…"
            />
          </label>

          <div className="mx-form-row">
            <label>
              Platform
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
              >
                <option value="shorts">YouTube Shorts</option>
                <option value="reels">Instagram Reels</option>
                <option value="tiktok">TikTok</option>
              </select>
            </label>
            <label>
              Target length (sec)
              <input
                type="number"
                min={8}
                max={90}
                value={targetSeconds}
                onChange={(e) =>
                  setTargetSeconds(Number(e.target.value) || 30)
                }
              />
            </label>
            <label>
              Max clips
              <input
                type="number"
                min={1}
                max={20}
                value={maxClips}
                onChange={(e) => setMaxClips(Number(e.target.value) || 5)}
              />
            </label>
          </div>

          <div className="mx-desk-actions">
            <button
              type="button"
              className="mx-btn primary"
              disabled={aiBusy}
              onClick={() => void generateIdea()}
            >
              {aiBusy ? "Thinking…" : "AI: create idea from brief"}
            </button>
            <button
              type="button"
              className="mx-btn ghost"
              onClick={() => setStep("idea")}
            >
              I’ll enter my own idea
            </button>
          </div>
          {aiNote && <p className="mx-muted">{aiNote}</p>}
        </section>
      )}

      {step === "idea" && (
        <section className="mx-studio-form">
          <h2 className="mx-section-title">3. Idea — AI fit-check</h2>
          <label>
            Concept
            <textarea
              rows={7}
              value={idea}
              onChange={(e) => {
                setIdea(e.target.value);
                setFit(null);
              }}
              placeholder="AI idea appears here — or type your own…"
            />
          </label>
          <div className="mx-desk-actions">
            <button
              type="button"
              className="mx-btn ghost"
              disabled={aiBusy}
              onClick={() => void generateIdea()}
            >
              {aiBusy ? "…" : "Regenerate with AI"}
            </button>
            <button
              type="button"
              className="mx-btn primary"
              disabled={aiBusy || !idea.trim()}
              onClick={() => void runFitCheck()}
            >
              {aiBusy ? "Checking…" : "AI: does this fit?"}
            </button>
          </div>
          {aiNote && <p className="mx-muted">{aiNote}</p>}

          {fit && (
            <div className={"mx-fit " + (fit.fits ? "ok" : "bad")}>
              <div className="mx-fit-head">
                <strong>{fit.fits ? "Fits the brief" : "Needs work"}</strong>
                <span className="mx-badge">
                  {fit.score}/100 · {fit.backend || "ai"}
                </span>
              </div>
              <ul>
                {fit.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
                {fit.gaps.length > 0 && (
                  <li>Still missing: {fit.gaps.join("; ")}</li>
                )}
              </ul>
              {fit.refinedIdea && fit.refinedIdea !== idea && (
                <div className="mx-refined">
                  <p className="mx-hint">Suggested refinement</p>
                  <pre>{fit.refinedIdea}</pre>
                  <button
                    type="button"
                    className="mx-btn ghost"
                    onClick={() => {
                      setIdea(fit.refinedIdea);
                      setFit(null);
                    }}
                  >
                    Use refined idea
                  </button>
                </div>
              )}
              <div className="mx-desk-actions">
                <button
                  type="button"
                  className="mx-btn primary"
                  onClick={acceptIdeaAndFind}
                >
                  Accept &amp; find videos
                </button>
                <button
                  type="button"
                  className="mx-btn ghost"
                  onClick={() => setStep("brief")}
                >
                  Edit brief
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {step === "sources" && (
        <section className="mx-studio-form">
          <h2 className="mx-section-title">4. Sources</h2>
          <div className="mx-source-list">
            {sources.map((s) => (
              <article key={s.id} className="mx-source-card">
                <strong>{s.title}</strong>
                <p className="mx-muted">{s.why}</p>
                {s.durationHint && (
                  <span className="mx-badge">{s.durationHint}</span>
                )}
                {!s.url.startsWith("data:") && (
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mx-link"
                  >
                    {s.url.startsWith("blob:") ? "Local upload" : s.url}
                  </a>
                )}
                {s.url.startsWith("data:") && (
                  <span className="mx-muted">Brand library asset (local)</span>
                )}
              </article>
            ))}
          </div>
          <div className="mx-desk-actions">
            <button
              type="button"
              className="mx-btn primary"
              disabled={busy}
              onClick={() => void runClipJob()}
            >
              {busy ? "Starting…" : "Start clip job"}
            </button>
            <button
              type="button"
              className="mx-btn ghost"
              onClick={() => setStep("idea")}
            >
              Back to idea
            </button>
          </div>
          {error && <p className="mx-error">{error}</p>}
        </section>
      )}

      {(step === "job" || job) && (
        <section className="mx-job">
          <h2 className="mx-section-title">5. Clip job</h2>
          {job ? (
            <>
              <div className="mx-job-row">
                <strong>Job {job.id.slice(0, 8)}</strong>
                <span className="mx-badge">{job.status}</span>
              </div>
              {typeof job.progress === "number" && (
                <div className="mx-boot-track" style={{ marginTop: 10 }}>
                  <div
                    className="mx-boot-fill"
                    style={{ width: `${job.progress}%` }}
                  />
                </div>
              )}
              {job.status === "error" && job.error && (
                <p className="mx-error">{job.error}</p>
              )}
              {job.status === "done" && (
                <p className="mx-notes">
                  Done.{" "}
                  <a
                    href={videoUrlForJob(job.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open output
                  </a>
                </p>
              )}
            </>
          ) : (
            <p className="mx-muted">No job yet.</p>
          )}
          {error && <p className="mx-error">{error}</p>}
        </section>
      )}

      <style>{`
        .mx-clipster { max-width: 720px; }
        .mx-studio-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
        .mx-studio-head h1 { margin: 0 0 4px; font-size: 22px; }
        .mx-studio-sub { margin: 0; color: var(--mx-muted, #8b9bb4); font-size: 13px; max-width: 440px; line-height: 1.45; }
        .mx-steps { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .mx-step {
          border: 1px solid var(--mx-line, #2a3548); background: var(--mx-panel, #121826);
          color: inherit; border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 11px;
          text-transform: uppercase; letter-spacing: 0.04em; cursor: pointer;
        }
        .mx-step.on { border-color: var(--mx-accent, #5b8cff); background: rgba(91,140,255,0.15); }
        .mx-section-title { margin: 8px 0 4px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--mx-muted, #8b9bb4); }
        .mx-studio-form {
          background: var(--mx-panel, #121826); border: 1px solid var(--mx-line, #2a3548);
          border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 12px; margin-bottom: 16px;
        }
        .mx-studio-form label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--mx-muted, #8b9bb4); }
        .mx-label-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .mx-btn-mini {
          border: 1px solid var(--mx-line, #2a3548); background: transparent; color: inherit;
          border-radius: 8px; padding: 3px 8px; font: inherit; font-size: 11px; cursor: pointer;
        }
        .mx-studio-form input, .mx-studio-form select, .mx-studio-form textarea {
          border-radius: 10px; border: 1px solid var(--mx-line, #2a3548); background: var(--mx-bg, #0b0f17);
          color: var(--mx-text, #e8eef8); padding: 10px 12px; font: inherit; font-size: 14px;
        }
        .mx-form-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .mx-upload-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .mx-muted { color: var(--mx-muted, #8b9bb4); font-size: 13px; }
        .mx-error { color: var(--mx-danger, #ff6b7a); font-size: 13px; margin: 0; }
        .mx-badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--mx-line, #2a3548); }
        .mx-fit { border-radius: 12px; padding: 12px 14px; border: 1px solid var(--mx-line, #2a3548); }
        .mx-fit.ok { border-color: rgba(61,214,198,0.5); background: rgba(61,214,198,0.08); }
        .mx-fit.bad { border-color: rgba(255,107,122,0.5); background: rgba(255,107,122,0.08); }
        .mx-fit-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; gap: 8px; }
        .mx-fit ul { margin: 0; padding-left: 18px; font-size: 13px; }
        .mx-refined { margin-top: 10px; }
        .mx-refined pre {
          white-space: pre-wrap; font-size: 12px; background: var(--mx-bg, #0b0f17);
          padding: 10px; border-radius: 8px; border: 1px solid var(--mx-line, #2a3548);
        }
        .mx-source-list { display: flex; flex-direction: column; gap: 10px; }
        .mx-source-card {
          border: 1px solid var(--mx-line, #2a3548); border-radius: 12px; padding: 12px;
          display: flex; flex-direction: column; gap: 6px;
        }
        .mx-link { font-size: 12px; word-break: break-all; color: var(--mx-accent, #5b8cff); }
        .mx-job {
          background: var(--mx-panel, #121826); border: 1px solid var(--mx-line, #2a3548);
          border-radius: 14px; padding: 16px; margin-bottom: 16px;
        }
        .mx-job-row { display: flex; justify-content: space-between; align-items: center; }
        .mx-desk-actions { display: flex; flex-wrap: wrap; gap: 10px; }
        .mx-btn {
          border: 1px solid var(--mx-line, #2a3548); background: var(--mx-panel-2, #1a2233);
          color: inherit; border-radius: 10px; padding: 9px 16px; font: inherit; font-size: 13px;
          font-weight: 600; cursor: pointer;
        }
        .mx-btn.primary { background: linear-gradient(135deg, #5b8cff, #4a6fd4); border-color: transparent; color: #fff; }
        .mx-btn.ghost { background: transparent; }
        .mx-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .mx-boot-track { height: 6px; border-radius: 999px; background: #1a2233; overflow: hidden; }
        .mx-boot-fill { height: 100%; background: linear-gradient(90deg, #5b8cff, #3dd6c6); }
        @media (max-width: 600px) { .mx-form-row { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
