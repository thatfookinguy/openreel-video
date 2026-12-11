"""
MarketXyn Operator — Modal.com stub.
Deploy: modal deploy modal/operator_app.py
Set MX_MODAL_URL to the resulting endpoint so mx-api-server.mjs can forward.
"""

from __future__ import annotations

import os
from typing import Any

import modal

app = modal.App("marketxyn-operator")

image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("fastapi", "uvicorn", "httpx", "pydantic")
)


@app.function(image=image, timeout=60)
@modal.web_endpoint(method="POST")
def operator(payload: dict[str, Any]) -> dict[str, Any]:
    """Minimal cloud operator. Swap in Bedrock / OpenAI later."""
    message = (payload.get("message") or payload.get("text") or "").strip()
    history = payload.get("history") or []

    # Lightweight routing (mirror of local-operator)
    lower = message.lower()
    studio = "affiliate"
    if any(k in lower for k in ("youtube", "youtu.be", "tiktok", "clip", "short")):
        studio = "clips"
    elif any(k in lower for k in ("publish", "caption", "instagram", "reddit")):
        studio = "publish"
    elif any(k in lower for k in ("coloring", "ebook", "digital product", "guide")):
        studio = "products"
    elif any(k in lower for k in ("script", "storyboard", "story", "voiceover")):
        studio = "video"

    reply = (
        f"[Modal operator] Routed to **{studio}**. "
        "Wire Bedrock or your preferred LLM here for full answers. "
        f"You said: {message[:240]}"
    )

    return {
        "reply": reply,
        "actions": [{"type": "navigate", "studio": studio}],
        "meta": {"backend": "modal", "history_len": len(history)},
    }


@app.local_entrypoint()
def main() -> None:
    print("Deploy with: modal deploy modal/operator_app.py")
    print("Then set MX_MODAL_URL to the web endpoint.")
