// Part of the imperative shell (DESIGN.md): the Worker entry.
import { Api, webhookCallback } from "grammy/web";
import type { BotFullInfo } from "grammy/types";

import { createBot } from "./bot.ts";
import { handleCron } from "./daily.ts";

/** Worker entry: Telegram updates via the webhook and the daily meal plans via Cron Triggers. */
export default {
  /** Passes updates to the bot; grammY rejects requests without the secret token with 401. */
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // A new bot for each request: a deployment that only changes bindings may keep the isolate,
    // and a bot kept from an earlier request would still use the old values (Cloudflare,
    // "Making changes to bindings"). The bot info comes from `BOT_INFO`, so the Worker never
    // calls `getMe` (ADR 0011).
    // API calls time out before grammY's webhook does (after 10 s), so the error boundary
    // handles the error and Telegram does not resend the update (SPEC.md, "Errors"). An update
    // calls Mensaar (3 s, src/mensaar.ts) and the Bot API at most twice: 3 + 2 × 3 = 9 s.
    const bot = createBot(env.BOT_TOKEN, env.CHATS, {
      client: { timeoutSeconds: 3 },
      // The result of `getMe`, copied into `BOT_INFO` (README, "Configuration").
      botInfo: JSON.parse(env.BOT_INFO) as BotFullInfo,
    });
    // After its timeout, grammY answers 200 while the update is still being handled. Workers may
    // cancel that work once the response is sent unless it is passed to `waitUntil` (Cloudflare,
    // "waitUntil"). grammY has no hook for this, so its `handleUpdate` is wrapped.
    const handleUpdate = bot.handleUpdate.bind(bot);
    bot.handleUpdate = (update, webhookReplyEnvelope) => {
      const handling = handleUpdate(update, webhookReplyEnvelope);
      ctx.waitUntil(handling);
      return handling;
    };
    const handleWebhook = webhookCallback(bot, "cloudflare-mod", {
      secretToken: env.WEBHOOK_SECRET,
      // If handling takes longer anyway (e.g. a slow KV), grammY answers 200 instead of an
      // error, so Telegram does not resend the update.
      onTimeout: () => {
        console.error(
          "handling the update takes longer than the webhook's 10 s; answered 200 and still handling it",
        );
      },
    });
    return handleWebhook(request);
  },

  /** Sends the daily meal plans with the bot's API. */
  scheduled(controller: ScheduledController, env: Env): Promise<void> {
    return handleCron(new Api(env.BOT_TOKEN), env.CHATS, controller);
  },
};
