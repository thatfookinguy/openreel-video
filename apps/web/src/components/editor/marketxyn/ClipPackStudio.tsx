import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { extractUrl } from "../../marketxyn/brand";
import {
  createClipJob,
  getJob,
  videoUrlForJob,
  type JobStatus,
} from "../../lib/mx-engine/client";

const PREFILL_KEY = "mx_desk_prompt";

type Step = "brief" | "idea" | "sources" | "job";

type FitResult = {
  fits: boolean;
  score: number; // 0–100
  reasons: string[];
  gaps: string[];
  refinedIdea: string;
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
    .split(/\n|,|;/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Local fit checker — OpenRouter can replace later via operator/API */
function checkFit(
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
      : Math.round((hits.length / lookingFor.length) * 100);
  const penalty = violations.length * 25;
  const score = Math.max(0, Math.min(100, reqScore - penalty));
  const fits = score >= 55 && violations.length === 0;

  const reasons: string[] = [];
  if (hits.length) reasons.push(`Covers: ${hits.join("; ")}`);
  if (violations.length)
    reasons.push(`Conflicts with “not accepted”: ${violations.join("; ")}`);
  if (!lookingFor.length && !notAccepted.length)
    reasons.push("No brief constraints set — add requirements for a stricter check.");

  let refinedIdea = idea.trim();
  if (gaps.length && refinedIdea) {
    refinedIdea = `${refinedIdea}\n\n[Add to cover brief: ${gaps.slice(0, 3).join("; ")}]`;
  }
  if (violations.length) {
    refinedIdea = `${refinedIdea}\n\n[Remove / avoid: ${violations.join("; ")}]`;
  }

  return { fits, score, reasons, gaps, refinedIdea };
}

function inventIdea(lookingFor: string[], notAccepted: string[], topic: string): string {
  const want = lookingFor.length
    ? lookingFor.slice(0, 4).join(", ")
    : "strong hook, clear payoff, mobile-first";
  const avoid = notAccepted.length
    ? `Avoid: ${notAccepted.slice(0, 4).join(", ")}.`
    : "Avoid cluttered text and weak openers.";
  const seed = topic.trim() || "this niche";
  return [
    `Concept: 3-beat short about ${seed}.`,
    `Open on the pain in under 2s, then one proof moment, end on a single CTA.`,
    `Must feel: ${want}.`,
    avoid,
    `Format: vertical 9:16, captions safe, 15–35s.`,
  ].join(" ");
}

function suggestSources(
  idea: string,
  lookingFor: string[],
  sourceUrl: string,
): SourceHit[] {
  const tag = lookingFor[0] || "highlight";
  const base = sourceUrl.trim();
  const hits: SourceHit[] = [];

  if (base) {
    hits.push({
      id: "src-primary",
      title: "Your source video",
      url: base,
      why: "Primary input you provided — pull hooks and proof beats from here.",
      durationHint: "full",
    });
  }

  // Placeholder discovery rows — engine / search API can replace
  hits.push(
    {
      id: "src-broll-1",
      title: `B-roll matching “${tag}”`,
      url: base || "https://www.youtube.com/results?search_query=" + encodeURIComponent(tag + " b-roll"),
      why: `Search/suggest material for “${tag}” to intercut with talking points.`,
      durationHint: "5–15s cuts",
    },
    {
      id: "src-hook",
      title: "Hook reference pack",
      url: base || "https://www.youtube.com/results?search_query=" + encodeURIComponent((idea || tag).slice(0, 40) + " short"),
      why: "Reference pacing and openers that fit the brief before you lock cuts.",
      durationHint: "refs",
    },
  );

  return hits;
}

export function ClipPackStudio() {
  const [step, setStep] = useState<Step>("brief");

  // Source
  const [videoUrl, setVideoUrl] = useState("");
  const [uploadName, setUploadName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Clipster-style brief
  const [lookingFor, setLookingFor] = useState("");
  const [notAccepted, setNotAccepted] = useState("");
  const [notes, setNotes] = useState("");
  const [platform, setPlatform] = useState("shorts");
  const [targetSeconds, setTargetSeconds] = useState(30);
  const [maxClips, setMaxClips] = useState(5);

  // Idea
  const [idea, setIdea] = useState("");
  const [fit, setFit] = useState<FitResult | null>(null);

  // Sources + job
  const [sources, setSources] = useState<SourceHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const reqList = useMemo(() => splitLines(lookingFor), [lookingFor]);
  const banList = useMemo(() => splitLines(notAccepted), [notAccepted]);

  useEffect(() => {
    try {
      const text = sessionStorage.getItem(PREFILL_KEY) || "";
      const u = extractUrl(text);
      if (u) setVideoUrl(u);
      else if (text && text.length < 200) setNotes(text);
    } catch {
      /* ignore */
    }
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const onFile = (file: File | null) => {
    if (!file) return;
    setUploadName(file.name);
    // Local object URL for preview path; engine upload can hook here later
    const obj = URL.createObjectURL(file);
    setVideoUrl(obj);
  };

  const generateIdea = () => {
    const topic = notes || uploadName || videoUrl || "the product";
    const next = inventIdea(reqList, banList, topic);
    setIdea(next);
    setFit(checkFit(next, reqList, banList));
    setStep("idea");
  };

  const runFitCheck = () => {
    const result = checkFit(idea, reqList, banList);
    setFit(result);
    setStep("idea");
  };

  const acceptIdeaAndFind = () => {
    const result = fit || checkFit(idea, reqList, banList);
    setFit(result);
    setSources(suggestSources(idea, reqList, videoUrl));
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
          ? "Upload is ready locally — point the engine at a public URL or enable upload API to process this file."
          : "Add a video URL (or upload) before starting the clip job.",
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
        style: [idea.slice(0, 200), lookingFor, notAccepted ? `avoid:${notAccepted}` : ""]
          .filter(Boolean)
          .join(" | "),
      });
      setJob({ id: job_id, status: "queued", progress: 0 });
      startPoll(job_id);
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : String(e)) +
          " — is the engine running? (Control room URL)",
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
            Link or upload → brief (want / not accepted) → idea fit-check → find sources → clip.
          </p>
        </div>
        <div className="mx-steps">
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
              placeholder="https://youtube.com/watch?v=… or any page with video"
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

          <h2 className="mx-section-title">2. Brief (Clipster-style)</h2>
          <label>
            Looking for <span className="mx-hint">(requirements — one per line)</span>
            <textarea
              rows={4}
              value={lookingFor}
              onChange={(e) => setLookingFor(e.target.value)}
              placeholder={"e.g.\nStrong 1-second hook\nFace cam or clear product demo\nBold captions\nUnder 30s\nEnergy / upbeat"}
            />
          </label>
          <label>
            Not accepted <span className="mx-hint">(exclusions — fonts, styles, no-gos)</span>
            <textarea
              rows={4}
              value={notAccepted}
              onChange={(e) => setNotAccepted(e.target.value)}
              placeholder={"e.g.\nComic Sans or novelty fonts\nSlow intros\nWatermarks from other apps\nCopyrighted music without license\nHorizontal only"}
            />
          </label>
          <label>
            Extra notes / topic
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Audience, product, campaign angle…"
            />
          </label>

          <div className="mx-form-row">
            <label>
              Platform
              <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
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
                onChange={(e) => setTargetSeconds(Number(e.target.value) || 30)}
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
            <button type="button" className="mx-btn primary" onClick={generateIdea}>
              Create idea from brief
            </button>
            <button
              type="button"
              className="mx-btn ghost"
              onClick={() => {
                setStep("idea");
              }}
            >
              I’ll enter my own idea
            </button>
          </div>
        </section>
      )}

      {step === "idea" && (
        <section className="mx-studio-form">
          <h2 className="mx-section-title">3. Idea — build or check fit</h2>
          <label>
            Your concept
            <textarea
              rows={6}
              value={idea}
              onChange={(e) => {
                setIdea(e.target.value);
                setFit(null);
              }}
              placeholder="Describe the clip concept you’re thinking…"
            />
          </label>
          <div className="mx-desk-actions">
            <button
              type="button"
              className="mx-btn ghost"
              onClick={generateIdea}
            >
              Regenerate idea
            </button>
            <button
              type="button"
              className="mx-btn primary"
              disabled={!idea.trim()}
              onClick={runFitCheck}
            >
              Does this fit the brief?
            </button>
          </div>

          {fit && (
            <div className={"mx-fit " + (fit.fits ? "ok" : "bad")}>
              <div className="mx-fit-head">
                <strong>{fit.fits ? "Fits the brief" : "Needs work"}</strong>
                <span className="mx-badge">{fit.score}/100</span>
              </div>
              <ul>
                {fit.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
                {fit.gaps.length > 0 && (
                  <li>Still missing: {fit.gaps.join("; ")}</li>
                )}
              </ul>
              {fit.refinedIdea !== idea && (
                <div className="mx-refined">
                  <p className="mx-hint">Suggested refinement</p>
                  <pre>{fit.refinedIdea}</pre>
                  <button
                    type="button"
                    className="mx-btn ghost"
                    onClick={() => setIdea(fit.refinedIdea)}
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
          <h2 className="mx-section-title">4. Sources that fit the project</h2>
          <p className="mx-muted">
            Starting points from your URL/upload plus suggested searches. Engine
            clip job uses your primary URL when it’s a real network link.
          </p>
          <div className="mx-source-list">
            {sources.map((s) => (
              <article key={s.id} className="mx-source-card">
                <strong>{s.title}</strong>
                <p className="mx-muted">{s.why}</p>
                {s.durationHint && (
                  <span className="mx-badge">{s.durationHint}</span>
                )}
                <a href={s.url} target="_blank" rel="noreferrer" className="mx-link">
                  {s.url.startsWith("blob:") ? "Local upload" : s.url}
                </a>
              </article>
            ))}
          </div>
          <div className="mx-desk-actions">
            <button
              type="button"
              className="mx-btn primary"
              disabled={busy}
              onClick={runClipJob}
            >
              {busy ? "Starting…" : "Start clip job on primary source"}
            </button>
            <button type="button" className="mx-btn ghost" onClick={() => setStep("idea")}>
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
            <p className="mx-muted">No job yet — run from Sources when ready.</p>
          )}
          {error && <p className="mx-error">{error}</p>}
        </section>
      )}

      <style>{`
        .mx-clipster { max-width: 720px; }
        .mx-studio-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
        .mx-studio-head h1 { margin: 0 0 4px; font-size: 22px; }
        .mx-studio-sub { margin: 0; color: var(--mx-muted, #8b9bb4); font-size: 13px; line-height: 1.45; max-width: 420px; }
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
        .mx-studio-form input, .mx-studio-form select, .mx-studio-form textarea {
          border-radius: 10px; border: 1px solid var(--mx-line, #2a3548); background: var(--mx-bg, #0b0f17);
          color: var(--mx-text, #e8eef8); padding: 10px 12px; font: inherit; font-size: 14px;
        }
        .mx-form-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .mx-upload-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .mx-hint { font-weight: 400; opacity: 0.8; }
        .mx-muted { color: var(--mx-muted, #8b9bb4); font-size: 13px; }
        .mx-error { color: var(--mx-danger, #ff6b7a); font-size: 13px; margin: 0; }
        .mx-badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--mx-line, #2a3548); }
        .mx-fit { border-radius: 12px; padding: 12px 14px; border: 1px solid var(--mx-line, #2a3548); }
        .mx-fit.ok { border-color: rgba(61,214,198,0.5); background: rgba(61,214,198,0.08); }
        .mx-fit.bad { border-color: rgba(255,107,122,0.5); background: rgba(255,107,122,0.08); }
        .mx-fit-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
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
        @media (max-width: 600px) {
          .mx-form-row { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
