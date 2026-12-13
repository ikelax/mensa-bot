// Sets the webhook, commands, descriptions and inline mode once after deploying
// (docs/spec/setup.md).
// Run with `npm run setup` (test bot, loads .dev.vars) or `npm run setup:prod` (production bot,
// loads .prod.vars).
import { Api } from "grammy/web";
import type { BotCommand } from "grammy/types";

/** Description shown in an empty chat with the bot (docs/spec/setup.md, "Descriptions"). */
const DESCRIPTION =
  "Ich schicke dir die Speisepläne der Mensa/Mensacafe, des Cafe Barista und des Mensagartens an der Universität des Saarlandes.";

/** Short description shown on the bot's profile. */
const SHORT_DESCRIPTION =
  "Speisepläne der Mensen an der Universität des Saarlandes";

/** Placeholder in the input field after the bot's username in inline mode. */
const INLINE_QUERY_PLACEHOLDER = "Tag wählen";

/** Command menu of private chats. */
const COMMANDS: BotCommand[] = [
  { command: "start", description: "Bot starten" },
  { command: "help", description: "Hilfe anzeigen" },
  {
    command: "register",
    description: "An Wochentagen um 8 Uhr die Speisepläne bekommen",
  },
  { command: "unregister", description: "Keine Speisepläne mehr bekommen" },
];

/** Sets the webhook, the command menu, the descriptions and inline mode. */
async function setUpTelegram(
  api: Api,
  config: { webhookUrl: string; webhookSecret: string },
): Promise<void> {
  await api.setWebhook(config.webhookUrl, {
    secret_token: config.webhookSecret,
    allowed_updates: ["message", "callback_query", "inline_query"],
  });
  await api.setMyCommands(COMMANDS, { scope: { type: "all_private_chats" } });
  await api.setMyDescription(DESCRIPTION);
  await api.setMyShortDescription(SHORT_DESCRIPTION);
  await api.setMySettings({
    supports_inline_queries: true,
    inline_query_placeholder: INLINE_QUERY_PLACEHOLDER,
  });
}

// Widened because the generated Worker types declare the secrets as always set.
const env: Record<string, string | undefined> = process.env;
const { BOT_TOKEN, WEBHOOK_URL, WEBHOOK_SECRET } = env;
if (!BOT_TOKEN || !WEBHOOK_URL || !WEBHOOK_SECRET) {
  throw new Error(
    "Set BOT_TOKEN, WEBHOOK_URL and WEBHOOK_SECRET in .dev.vars or .prod.vars",
  );
}

await setUpTelegram(new Api(BOT_TOKEN), {
  webhookUrl: WEBHOOK_URL,
  webhookSecret: WEBHOOK_SECRET,
});
console.log(`Webhook set to ${WEBHOOK_URL}`);
