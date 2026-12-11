// Part of the imperative shell (DESIGN.md): the Worker entry.
import { Api, webhookCallback } from "grammy/web";
import type { BotFullInfo } from "grammy/types";

import { createBot } from "./bot.ts";
import { handleCron } from "./daily.ts";

/** `getMe`'s result and the token it is for, kept for the isolate's lifetime. */
let botInfo: { token: string; info: BotFullInfo } | undefined;

/** Worker entry: Telegram updates via the webhook and the daily meal plans via Cron Triggers. */
export default {
  /** Passes updates to the bot; grammY rejects requests without the secret token with 401. */
  async fetch(request: Request, env: Env): Promise<Response> {
    // A new bot for each request: a deployment that only changes bindings may keep the isolate,
    // and a bot kept from an earlier request would still use the old values (Cloudflare,
    // "Making changes to bindings"). `getMe` still runs only once per isolate and token.
    // API calls time out before grammY's webhook does (after 10 s), so the error boundary
    // handles the error and Telegram does not resend the update (SPEC.md, "Errors"). An update
    // calls Mensaar (3 s, src/mensaar.ts) and the Bot API at most twice: 3 + 2 × 3 = 9 s.
    const bot = createBot(env.BOT_TOKEN, env.CHATS, {
      client: { timeoutSeconds: 3 },
      ...(botInfo?.token === env.BOT_TOKEN && { botInfo: botInfo.info }),
    });
    const handleUpdate = webhookCallback(bot, "cloudflare-mod", {
      secretToken: env.WEBHOOK_SECRET,
      // If handling takes longer anyway (e.g. a slow KV), grammY answers 200 instead of an
      // error, so Telegram does not resend the update.
      onTimeout: () => {
        console.error("could not handle update within the webhook's 10 s");
      },
    });
    const response = await handleUpdate(request);
    botInfo = { token: env.BOT_TOKEN, info: bot.botInfo };
    return response;
  },

  /** Sends the daily meal plans with the bot's API. */
  scheduled(controller: ScheduledController, env: Env): Promise<void> {
    return handleCron(new Api(env.BOT_TOKEN), env.CHATS, controller);
  },
};
