/**
 * Lightweight MarketXyn operator API.
 * Run: node apps/web/server/mx-api-server.mjs
 * Proxied in Vite via vite-plugins/mx-api-proxy.ts
 */
import http from "node:http";
import { URL } from "node:url";

const PORT = Number(process.env.MX_API_PORT || 8787);

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(data);
}

function routeDesk(text) {
  const t = (text || "").toLowerCase();
  if (/youtube\.com|youtu\.be|clip|short|repost|tiktok/.test(t)) return "clips";
  if (/publish|caption|instagram|reddit|pinterest|post to/.test(t)) return "publish";
  if (/coloring|ebook|checklist|digital product|gumroad|etsy/.test(t)) return "products";
  if (/landing|webpage|squeeze|sales page/.test(t)) return "web";
  if (/script|storyboard|story\b|voiceover/.test(t)) return "video";
  if (/http|affiliate|offer|ad\b|campaign|cta/.test(t)) return "affiliate";
  return "affiliate";
}

function localReply(message) {
  const studio = routeDesk(message);
  const actions = studio ? [{ type: "navigate", studio }] : [];
  let reply =
    "Operator online (local). I routed this to the best studio. Connect Modal or Bedrock for fuller answers.";
  if (studio === "clips") reply = "Opening Clip pack. Paste more context (length, platform) if you have it.";
  if (studio === "affiliate") reply = "Opening Ad Pack. I’ll draft hooks once the offer link is clear.";
  if (studio === "publish") reply = "Publish hub — ready for captions.";
  if (studio === "products") reply = "Digital products — describe the brief.";
  return { reply, actions };
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    return json(res, 204, {});
  }

  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return json(res, 200, { ok: true, service: "mx-api" });
  }

  if (req.method === "POST" && (url.pathname === "/operator" || url.pathname === "/mx-api/operator")) {
    let body = "";
    for await (const chunk of req) body += chunk;
    let message = "";
    try {
      const parsed = JSON.parse(body || "{}");
      message = parsed.message || parsed.text || "";
    } catch {
      message = body;
    }

    // Optional: forward to Modal if MX_MODAL_URL is set
    const modalUrl = process.env.MX_MODAL_URL;
    if (modalUrl) {
      try {
        const r = await fetch(modalUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message }),
        });
        if (r.ok) {
          const data = await r.json();
          return json(res, 200, data);
        }
      } catch (e) {
        console.warn("Modal forward failed, using local", e.message);
      }
    }

    return json(res, 200, localReply(message));
  }

  json(res, 404, { error: "not found" });
});

server.listen(PORT, () => {
  console.log(`MarketXyn API on http://127.0.0.1:${PORT}`);
});
