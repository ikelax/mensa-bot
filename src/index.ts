import { Api, webhookCallback } from "grammy/web";

import { createBot } from "./bot.ts";
import { sendDailyMealPlans } from "./daily.ts";

type Handler = (request: Request) => Promise<Response>;

/** Created on the first request and kept for the isolate's lifetime, so `getMe` runs once. */
let handleUpdate: Handler | undefined;

/** Worker entry: Telegram updates via the webhook and the daily meal plans via Cron Triggers. */
export default {
  /** Passes updates to the bot; grammY rejects requests without the secret token with 401. */
  fetch(request: Request, env: Env): Promise<Response> {
    handleUpdate ??= webhookCallback(
      createBot(env.BOT_TOKEN, env.CHATS),
      "cloudflare-mod",
      { secretToken: env.WEBHOOK_SECRET },
    );
    return handleUpdate(request);
  },

  /** Sends the daily meal plans; it needs no `getMe`, so it only uses the API. */
  scheduled(controller: ScheduledController, env: Env): Promise<void> {
    return sendDailyMealPlans(
      new Api(env.BOT_TOKEN),
      env.CHATS,
      controller.scheduledTime,
    );
  },
};
