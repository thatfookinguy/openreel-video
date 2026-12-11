MarketXyn Studios — install overlay for OpenReel

1. Unzip this pack into your openreel-video repo root (or use INSTALL.ps1).
2. Copy files/ over the matching paths.
3. Install packages if needed: pnpm install (or bun).
4. Start engine: cd engine && pip install -r requirements.txt && python main.py
5. Start operator API: node apps/web/server/mx-api-server.mjs
6. Dev web: pnpm --filter web dev (or your usual Vite command)

Tagline: Create · Automate · Profit
Branch: marketxyn-studios
