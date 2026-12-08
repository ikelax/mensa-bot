// Part of the imperative shell (DESIGN.md): the Worker entry.
import { webhookCallback, type Bot } from "grammy/web";

import { createBot } from "./bot.ts";
import { handleCron } from "./daily.ts";

type Handler = (request: Request) => Promise<Response>;

/** Created once and kept for the isolate's lifetime, so `getMe` runs once. */
let bot: Bot | undefined;
let handleUpdate: Handler | undefined;

function getBot(env: Env): Bot {
  return (bot ??= createBot(env.BOT_TOKEN, env.CHATS));
}

/** Worker entry: Telegram updates via the webhook and the daily meal plans via Cron Triggers. */
export default {
  /** Passes updates to the bot; grammY rejects requests without the secret token with 401. */
  fetch(request: Request, env: Env): Promise<Response> {
    handleUpdate ??= webhookCallback(getBot(env), "cloudflare-mod", {
      secretToken: env.WEBHOOK_SECRET,
    });
    return handleUpdate(request);
  },

  /** Sends the daily meal plans with the bot's API. */
  scheduled(controller: ScheduledController, env: Env): Promise<void> {
    return handleCron(getBot(env).api, env.CHATS, controller);
  },
};
