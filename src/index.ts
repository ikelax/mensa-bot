// Part of the imperative shell (DESIGN.md): the Worker entry.
import { Api, webhookCallback } from "grammy/web";

import { createBot } from "./bot.ts";
import { handleCron } from "./daily.ts";

type Handler = (request: Request) => Promise<Response>;

/** Created once and kept for the isolate's lifetime, so `getMe` runs once. */
let handleUpdate: Handler | undefined;

/** Worker entry: Telegram updates via the webhook and the daily meal plans via Cron Triggers. */
export default {
  /** Passes updates to the bot; grammY rejects requests without the secret token with 401. */
  fetch(request: Request, env: Env): Promise<Response> {
    // API calls time out before grammY's webhook does (after 10 s), so the error boundary
    // handles the error and Telegram does not resend the update (SPEC.md, "Errors"). An update
    // calls Mensaar (3 s, src/mensaar.ts) and the Bot API at most twice: 3 + 2 × 3 = 9 s.
    handleUpdate ??= webhookCallback(
      createBot(env.BOT_TOKEN, env.CHATS, { client: { timeoutSeconds: 3 } }),
      "cloudflare-mod",
      { secretToken: env.WEBHOOK_SECRET },
    );
    return handleUpdate(request);
  },

  /** Sends the daily meal plans with the bot's API. */
  scheduled(controller: ScheduledController, env: Env): Promise<void> {
    return handleCron(new Api(env.BOT_TOKEN), env.CHATS, controller);
  },
};
