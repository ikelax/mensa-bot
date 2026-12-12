# 0001: Host on Cloudflare Workers

## Context

The old bot ran as plain JavaScript on Deno Deploy. The renewed bot also needs a schedule (daily
meal plans) and storage (registered chats). It should cost nothing to run and need no server to
maintain. The whoami-bot already runs on Cloudflare Workers; the same setup keeps both bots easy
to maintain.

## Decision

- The bot runs as a Cloudflare Worker and receives updates via a webhook
  (`webhookCallback(bot, "cloudflare-mod", { secretToken })`). Requests without the matching
  secret token get `401`.
- Code imports `grammy/web`, the build that uses the global `fetch` Workers provide.
- A new bot and webhook handler are created for each request: a deployment that only changes
  bindings may keep the isolate, and a bot kept from an earlier request would still use the old
  values (Cloudflare,
  [Making changes to bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/#making-changes-to-bindings)).
  `getMe`'s result is kept per token for the isolate's lifetime, so `getMe` usually runs once per
  isolate and token instead of once per update. Requests that overlap while no result for the
  token is kept yet each call `getMe`.
- Workers have no startup step, so `setWebhook`, `setMyCommands`, `setMyDescription` and
  `setMyShortDescription` are called by a one-off script (`npm run setup:prod`) after deploying.
- Secrets (`BOT_TOKEN`, `WEBHOOK_SECRET`) are Worker secrets, listed in `secrets.required` in
  `wrangler.jsonc`. `npm run deploy` uploads them from `.prod.vars`
  (`wrangler deploy --secrets-file`), so the setup script and the Worker always use the same
  values.
- Local testing uses a separate test bot, whose webhook points to a tunnel to `wrangler dev`.
  Since a webhook is set per bot, this never affects the production bot. The test bot's values
  are in `.dev.vars`, the production bot's in `.prod.vars`.
- Workers Logs are enabled (`observability`), so errors logged by the bot are visible.
- Registered chats are stored in Workers KV and the daily meal plans are sent by Cron Triggers
  ([ADR 0003](0003-daily-meal-plans.md)).

## Consequences

- Free on the Workers free plan and no server to maintain.
- No long polling; testing against Telegram needs a deployed Worker or a public tunnel.
- The setup script must be run again whenever the webhook secret, URL, commands or descriptions
  change.
- The Deno Deploy project can be shut down.
