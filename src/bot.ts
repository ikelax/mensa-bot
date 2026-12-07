// The web build of grammY uses the global `fetch`, which Workers provide.
import {
  Bot,
  InlineKeyboard,
  InlineQueryResultBuilder,
  Keyboard,
  type BotConfig,
  type Context,
} from "grammy/web";

import {
  allClosed,
  availableDays,
  berlinTime,
  currentDay,
  dayLabel,
  fetchMealPlans,
  mealPlanMessage,
  type Blocks,
  type MealPlans,
} from "./mealplans.ts";

/** Reply to `/start` (HTML). */
export const START_MESSAGE =
  'Hallo! Schick mir eine beliebige Nachricht und ich schicke dir die aktuellen Speisepläne von <a href="https://mensaar.de">Mensaar</a>.\n\n' +
  "Mit den Buttons unten bekommst du die aktuellen Speisepläne oder wählst im Menü einen Tag. /help zeigt mehr.";

/** Reply to `/help`; `username` is the bot's own username. */
export function helpMessage(username: string): string {
  return (
    "So benutzt du mich:\n" +
    "• Heute oder eine beliebige Nachricht: Ich schicke dir die aktuellen Speisepläne.\n" +
    "• Menü: Du wählst einen Tag.\n" +
    "• /register: Ich schicke dir an Wochentagen um 8 Uhr die Speisepläne. /unregister beendet das.\n" +
    `• In jedem Chat: Tipp @${username} und wähle einen Tag.`
  );
}

/** Replies to `/register` and `/unregister` (SPEC.md, "Texts"). */
export const REGISTER_MESSAGES = {
  registered:
    "Du bist angemeldet. Ab jetzt schicke ich dir an Wochentagen um 8 Uhr die Speisepläne.",
  alreadyRegistered: "Du bist schon angemeldet.",
  unregistered: "Du bist abgemeldet. Ich schicke dir keine Speisepläne mehr.",
  notRegistered: "Du bist nicht angemeldet.",
} as const;

/** Sent with the days of the menu. */
export const CHOOSE_DAY_MESSAGE = "Wähle einen Tag.";

/** Sent instead of a meal plan message if all canteens are closed. */
export const NO_MEAL_PLANS_MESSAGE = "Zurzeit gibt es keine Speisepläne.";

/** Sent instead of a meal plan message if Mensaar can't be reached. */
export const MENSAAR_UNAVAILABLE_MESSAGE =
  "Mensaar ist zurzeit nicht erreichbar. Versuch es später noch einmal.";

/** Reply keyboard of the private chat (SPEC.md, "Keyboard"). */
export const KEYBOARD = new Keyboard()
  .text("Heute")
  .text("Menü")
  .persistent()
  .resized();

/** Callback data of a day button in the menu: `day:` and the date. */
const DAY_DATA = /^day:\d{4}-\d{2}-\d{2}$/;

/** Replies with `text` and the reply keyboard. */
async function reply(ctx: Context, text: string): Promise<void> {
  await ctx.reply(text, { reply_markup: KEYBOARD });
}

/** Sends a meal plan message, or `NO_MEAL_PLANS_MESSAGE` if there is none. */
async function replyWithMealPlan(
  ctx: Context,
  blocks: Blocks | undefined,
): Promise<void> {
  if (blocks === undefined) {
    await reply(ctx, NO_MEAL_PLANS_MESSAGE);
    return;
  }
  await ctx.replyWithRichMessage({ blocks }, { reply_markup: KEYBOARD });
}

/**
 * Fetches the meal plans. If Mensaar can't be reached, it says so to the user and returns
 * `undefined` (SPEC.md, "Errors").
 */
async function fetchMealPlansOrReply(
  ctx: Context,
): Promise<MealPlans | undefined> {
  const plans = await fetchMealPlans();
  if (plans === undefined) {
    await reply(ctx, MENSAAR_UNAVAILABLE_MESSAGE);
  }
  return plans;
}

/** `Heute` and any other message (SPEC.md, "Heute"). */
async function sendCurrentDay(ctx: Context): Promise<void> {
  const plans = await fetchMealPlansOrReply(ctx);
  if (plans === undefined) {
    return;
  }
  const now = Date.now();
  const day = currentDay(plans, now);
  await replyWithMealPlan(
    ctx,
    day && mealPlanMessage(plans, day.date, now, day.closedForToday),
  );
}

/** `Menü`: the available days as an inline keyboard (SPEC.md, "Menü"). */
async function sendMenu(ctx: Context): Promise<void> {
  const plans = await fetchMealPlansOrReply(ctx);
  if (plans === undefined) {
    return;
  }
  const today = berlinTime(Date.now()).date;
  const days = availableDays(plans, today);
  if (days.length === 0) {
    await reply(ctx, NO_MEAL_PLANS_MESSAGE);
    return;
  }
  const keyboard = InlineKeyboard.from(
    days.map((date) => [
      InlineKeyboard.text(dayLabel(date, today), `day:${date}`),
    ]),
  );
  await ctx.reply(CHOOSE_DAY_MESSAGE, { reply_markup: keyboard });
}

/** A day in the menu: the meal plan message for that day. */
async function sendDay(ctx: Context, date: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const plans = await fetchMealPlansOrReply(ctx);
  if (plans === undefined) {
    return;
  }
  await replyWithMealPlan(
    ctx,
    allClosed(plans, date)
      ? undefined
      : mealPlanMessage(plans, date, Date.now()),
  );
}

/** An inline query result that sends `text`. */
function textResult(text: string) {
  return InlineQueryResultBuilder.article("none", text).text(text);
}

/** Inline queries: one result per available day (SPEC.md, "Inline queries"). */
async function answerInlineQuery(ctx: Context): Promise<void> {
  const plans = await fetchMealPlans();
  if (plans === undefined) {
    await ctx.answerInlineQuery([textResult(MENSAAR_UNAVAILABLE_MESSAGE)], {
      cache_time: 0,
    });
    return;
  }
  const now = Date.now();
  const today = berlinTime(now).date;
  const days = availableDays(plans, today);
  if (days.length === 0) {
    await ctx.answerInlineQuery([textResult(NO_MEAL_PLANS_MESSAGE)], {
      cache_time: 0,
    });
    return;
  }
  await ctx.answerInlineQuery(
    days.map((date) =>
      InlineQueryResultBuilder.article(date, dayLabel(date, today)).rich({
        blocks: mealPlanMessage(plans, date, now),
      }),
    ),
    { cache_time: 0 },
  );
}

/**
 * `/register` (`register` true) and `/unregister` (`register` false): adds or deletes the chat's
 * key in `chats` (SPEC.md, "Daily meal plans").
 */
async function setRegistered(
  ctx: Context,
  chats: KVNamespace,
  chatId: number,
  register: boolean,
): Promise<void> {
  const key = String(chatId);
  if (((await chats.get(key)) !== null) === register) {
    await reply(
      ctx,
      register
        ? REGISTER_MESSAGES.alreadyRegistered
        : REGISTER_MESSAGES.notRegistered,
    );
    return;
  }
  await (register ? chats.put(key, "") : chats.delete(key));
  await reply(
    ctx,
    register ? REGISTER_MESSAGES.registered : REGISTER_MESSAGES.unregistered,
  );
}

/**
 * Builds the bot (SPEC.md). In private chats it handles messages and the menu; elsewhere only
 * inline queries. `chats` holds the registered chats. Tests pass a fixed `botInfo` in
 * `botConfig`.
 */
export function createBot(
  token: string,
  chats: KVNamespace,
  botConfig?: BotConfig<Context>,
): Bot {
  const bot = new Bot(token, botConfig);

  // With webhooks `bot.catch` does not apply; without this boundary the error would reach
  // the Worker and Telegram would resend the update.
  const handlers = bot.errorBoundary(({ error, ctx }) => {
    console.error("could not handle update", ctx.update.update_id, error);
  });

  handlers.on("inline_query", answerInlineQuery);

  const privateChat = handlers.chatType("private");
  privateChat.command("start", (ctx) =>
    ctx.reply(START_MESSAGE, { parse_mode: "HTML", reply_markup: KEYBOARD }),
  );
  // Every bot has a username, even though the type of `getMe`'s result allows none.
  privateChat.command("help", (ctx) =>
    reply(ctx, helpMessage(String(ctx.me.username))),
  );
  privateChat.command("register", (ctx) =>
    setRegistered(ctx, chats, ctx.chat.id, true),
  );
  privateChat.command("unregister", (ctx) =>
    setRegistered(ctx, chats, ctx.chat.id, false),
  );
  privateChat.hears("Menü", sendMenu);
  privateChat.callbackQuery(DAY_DATA, (ctx) =>
    sendDay(ctx, ctx.callbackQuery.data.slice("day:".length)),
  );
  privateChat.on("callback_query", (ctx) => ctx.answerCallbackQuery());
  privateChat.on("message", sendCurrentDay);
  return bot;
}
