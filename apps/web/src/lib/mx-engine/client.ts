/**
 * MarketXyn Studio → Engine HTTP client.
 * Default base: http://127.0.0.1:8741 (override via localStorage mx_engine_url).
 */

export function getEngineBase(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:8741";
  return localStorage.getItem("mx_engine_url") || "http://127.0.0.1:8741";
}

async function request<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const base = getEngineBase().replace(/\/$/, "");
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Engine ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export type ClipJobRequest = {
  url: string;
  max_clips?: number;
  target_seconds?: number;
  platforms?: string[];
  style?: string;
};

export type JobStatus = {
  id: string;
  status: "queued" | "running" | "done" | "error";
  progress?: number;
  result?: unknown;
  error?: string;
};

export async function createClipJob(body: ClipJobRequest): Promise<{ job_id: string }> {
  return request("/v1/clips", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getJob(jobId: string): Promise<JobStatus> {
  return request(`/v1/jobs/${encodeURIComponent(jobId)}`);
}

export async function listJobs(): Promise<JobStatus[]> {
  return request("/v1/jobs");
}

export type AffiliatePlanRequest = {
  url?: string;
  product_name?: string;
  audience?: string;
  angle?: string;
};

export async function createAffiliatePlan(
  body: AffiliatePlanRequest,
): Promise<{ job_id: string } | { plan: unknown }> {
  return request("/v1/affiliate/plan", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function videoUrlForJob(jobId: string): string {
  const base = getEngineBase().replace(/\/$/, "");
  return `${base}/v1/jobs/${encodeURIComponent(jobId)}/video`;
}
