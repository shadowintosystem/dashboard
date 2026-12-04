# Ghrab Dashboard & Serverless API (`/dashboard`)

Standalone React + Express Serverless dashboard engineered for **Vercel** deployment.

## Architecture Highlights
- **Zero `/bot` or `discord.js` Coupling:** All live Discord data (guilds, channels, roles, bot status) and moderation actions (kick, clear chat, slow mode, welcome GIF dispatch) use **Discord REST API v10** directly via `BOT_TOKEN` with built-in TTL caching and `429 Retry-After` protection (`server/services/discordRest.ts`).
- **Shared Database (`DATABASE_URL`):** Connects via pure-JS `@libsql/client` to the exact same remote database (e.g., Turso LibSQL) used by `/bot` on Orihost/Pterodactyl.
- **Stateless Vercel Serverless Auth:** Uses signed HS256 **JWT** in `HttpOnly; Secure; SameSite=None; Partitioned` cookies (no `MemoryStore`), stateless HMAC-signed OAuth2 state tokens, and dynamic `REDIRECT_URI` from environment variables.

## Deploy on Vercel
1. Set Vercel **Root Directory** to `dashboard`.
2. Add environment variables from `.env.example` (`DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `BOT_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_GUILD_ID`, `DISCORD_OWNER_ID`, `REDIRECT_URI`, `APP_URL`, `JWT_SECRET`, `OWNER_PASSCODE`).
3. Add your `REDIRECT_URI` (`https://<your-vercel-domain>/auth/callback`) to **Discord Developer Portal -> OAuth2 -> Redirects**.
4. Deploy — `vercel.json` automatically builds the Vite frontend into `dist/` and routes `/api/*` and `/auth/*` to `api/index.ts`.
