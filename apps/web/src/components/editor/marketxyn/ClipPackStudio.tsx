import React, { useCallback, useEffect, useRef, useState } from "react";
import { createClipJob, getJob, videoUrlForJob, type JobStatus } from "../../lib/mx-engine/client";
import { extractUrl } from "../../marketxyn/brand";

const PREFILL_KEY = "mx_desk_prompt";

export function ClipPackStudio() {
  const [url, setUrl] = useState("");
  const [maxClips, setMaxClips] = useState(5);
  const [targetSeconds, setTargetSeconds] = useState(30);
  const [platform, setPlatform] = useState("shorts");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);
  const bootstrapped = useRef(false);

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    try {
      const text = sessionStorage.getItem(PREFILL_KEY) || "";
      const u = extractUrl(text);
      if (u) setUrl(u);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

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

  const run = useCallback(async () => {
    if (!url.trim()) return;
    setBusy(true);
    setError(null);
    setJob(null);
    try {
      const { job_id } = await createClipJob({
        url: url.trim(),
        max_clips: maxClips,
        target_seconds: targetSeconds,
        platforms: [platform],
      });
      setJob({ id: job_id, status: "queued", progress: 0 });
      startPoll(job_id);
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : String(e)) +
          " — is the engine running on the URL in Control room?",
      );
      setBusy(false);
    }
  }, [url, maxClips, targetSeconds, platform, startPoll]);

  return (
    <div className="mx-studio">
      <header className="mx-studio-head">
        <div>
          <h1>Clip pack</h1>
          <p className="mx-studio-sub">
            YouTube / URL → highlight clips + captions. Needs MarketXyn engine (default :8741).
          </p>
        </div>
      </header>

      <section className="mx-studio-form">
        <label>
          Video URL
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://youtube.com/watch?v=…"
          />
        </label>
        <div className="mx-form-row">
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
          <label>
            Target length (sec)
            <input
              type="number"
              min={10}
              max={90}
              value={targetSeconds}
              onChange={(e) => setTargetSeconds(Number(e.target.value) || 30)}
            />
          </label>
          <label>
            Platform
            <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="shorts">YouTube Shorts</option>
              <option value="reels">Instagram Reels</option>
              <option value="tiktok">TikTok</option>
            </select>
          </label>
        </div>
        <div className="mx-desk-actions">
          <button
            type="button"
            className="mx-btn primary"
            disabled={busy || !url.trim()}
            onClick={run}
          >
            {busy ? "Working…" : "Start clip job"}
          </button>
        </div>
        {error && <p className="mx-error">{error}</p>}
      </section>

      {job && (
        <section className="mx-job">
          <div className="mx-job-row">
            <strong>Job {job.id.slice(0, 8)}</strong>
            <span className="mx-badge">{job.status}</span>
          </div>
          {typeof job.progress === "number" && (
            <div className="mx-boot-track" style={{ marginTop: 10 }}>
              <div className="mx-boot-fill" style={{ width: `${job.progress}%` }} />
            </div>
          )}
          {job.status === "error" && job.error && (
            <p className="mx-error">{job.error}</p>
          )}
          {job.status === "done" && (
            <p className="mx-notes">
              Done.{" "}
              <a href={videoUrlForJob(job.id)} target="_blank" rel="noreferrer">
                Open output
              </a>
            </p>
          )}
        </section>
      )}

      <style>{`
        .mx-studio { max-width: 720px; }
        .mx-studio-head h1 { margin: 0 0 4px; font-size: 22px; }
        .mx-studio-sub { margin: 0 0 20px; color: var(--mx-muted); font-size: 13px; line-height: 1.45; }
        .mx-studio-form { background: var(--mx-panel); border: 1px solid var(--mx-line); border-radius: var(--mx-radius); padding: 16px; display: flex; flex-direction: column; gap: 12px; }
        .mx-studio-form label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--mx-muted); }
        .mx-studio-form input, .mx-studio-form select {
          border-radius: 10px; border: 1px solid var(--mx-line); background: var(--mx-bg);
          color: var(--mx-text); padding: 10px 12px; font: inherit; font-size: 14px;
        }
        .mx-form-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .mx-error { color: var(--mx-danger); font-size: 13px; margin: 0; }
        .mx-notes { font-size: 13px; color: var(--mx-muted); }
        .mx-job { margin-top: 16px; padding: 14px; border-radius: var(--mx-radius); border: 1px solid var(--mx-line); background: var(--mx-panel); }
        .mx-job-row { display: flex; justify-content: space-between; align-items: center; }
        .mx-badge { font-size: 11px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--mx-line); color: var(--mx-muted); }
        @media (max-width: 600px) { .mx-form-row { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
