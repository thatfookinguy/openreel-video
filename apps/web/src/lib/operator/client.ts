import type { OperatorChatRequest, OperatorChatResponse } from "./types";
import { localOperatorReply } from "./local-operator";

/**
 * Prefer POST /api/mx/operator (Vite proxy → API server → Modal).
 * Falls back to local operator if the API is down.
 */
export async function askOperator(
  req: OperatorChatRequest,
): Promise<OperatorChatResponse> {
  try {
    const res = await fetch("/api/mx/operator", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      const local = localOperatorReply(req.message);
      local.error = `API ${res.status}`;
      local.source = "local";
      return local;
    }
    return (await res.json()) as OperatorChatResponse;
  } catch {
    return localOperatorReply(req.message);
  }
}
