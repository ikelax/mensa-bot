// Part of the imperative shell (DESIGN.md): the Telegram bot. The web build of grammY uses the
// global `fetch`, which Workers provide.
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
  CHOOSE_DAY_MESSAGE,
  currentDay,
  dayStates,
  helpMessage,
  mealPlanMessage,
  MENSAAR_UNAVAILABLE_MESSAGE,
  NO_MEAL_PLANS_MESSAGE,
  REGISTER_MESSAGES,
  START_MESSAGE,
  type Blocks,
  type MealPlans,
} from "./core.ts";
import { fetchMealPlans } from "./mensaar.ts";

/** Reply keyboard of the private chat (docs/spec/private-chat.md, "Keyboard"). */
export const KEYBOARD = new Keyboard()
  .text("Aktuell")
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
  await (blocks === undefined
    ? reply(ctx, NO_MEAL_PLANS_MESSAGE)
    : ctx.replyWithRichMessage({ blocks }, { reply_markup: KEYBOARD }));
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

/** `Aktuell` and any other message (docs/spec/private-chat.md, "Aktuell"). */
async function sendCurrentDay(ctx: Context): Promise<void> {
  const plans = await fetchMealPlansOrReply(ctx);
  if (plans === undefined) {
    return;
  }
  const now = Date.now();
  const day = currentDay(plans, now);
  await replyWithMealPlan(
    ctx,
    day && mealPlanMessage(day.date, berlinTime(now).date, day.states),
  );
}

/** `Menü`: the available days as an inline keyboard (docs/spec/menu.md). */
async function sendMenu(ctx: Context): Promise<void> {
  const plans = await fetchMealPlansOrReply(ctx);
  if (plans === undefined) {
    return;
  }
  const days = availableDays(plans, Date.now());
  if (days.length === 0) {
    await reply(ctx, NO_MEAL_PLANS_MESSAGE);
    return;
  }
  const keyboard = InlineKeyboard.from(
    days.map(({ date, label }) => [InlineKeyboard.text(label, `day:${date}`)]),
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
  const states = dayStates(plans, date);
  await replyWithMealPlan(
    ctx,
    allClosed(states)
      ? undefined
      : mealPlanMessage(date, berlinTime(Date.now()).date, states),
  );
}

/** An inline query result that sends `text`. */
function textResult(text: string) {
  return InlineQueryResultBuilder.article("none", text).text(text);
}

/** Inline queries: one result per available day (docs/spec/inline-queries.md). */
async function answerInlineQuery(ctx: Context): Promise<void> {
  const plans = await fetchMealPlans();
  if (plans === undefined) {
    await ctx.answerInlineQuery([textResult(MENSAAR_UNAVAILABLE_MESSAGE)], {
      cache_time: 0,
    });
    return;
  }
  const now = Date.now();
  const days = availableDays(plans, now);
  if (days.length === 0) {
    await ctx.answerInlineQuery([textResult(NO_MEAL_PLANS_MESSAGE)], {
      cache_time: 0,
    });
    return;
  }
  const current = berlinTime(now);
  await ctx.answerInlineQuery(
    days.map(({ date, label }) =>
      InlineQueryResultBuilder.article(date, label).rich({
        blocks: mealPlanMessage(
          date,
          current.date,
          dayStates(plans, date, current),
        ),
      }),
    ),
    { cache_time: 0 },
  );
}

/**
 * `/register`: adds the chat's key to `chats` (docs/spec/daily-meal-plans.md). It writes the key
 * even if it reads it as present, since KV can read a stale value.
 */
async function register(
  ctx: Context,
  chats: KVNamespace,
  chatId: number,
): Promise<void> {
  const key = String(chatId);
  const registered = (await chats.get(key)) !== null;
  await chats.put(key, "");
  await reply(
    ctx,
    registered
      ? REGISTER_MESSAGES.alreadyRegistered
      : REGISTER_MESSAGES.registered,
  );
}

/**
 * `/unregister`: deletes the chat's key from `chats`. It deletes the key even if it reads it as
 * missing, since KV can read a stale value.
 */
async function unregister(
  ctx: Context,
  chats: KVNamespace,
  chatId: number,
): Promise<void> {
  const key = String(chatId);
  const registered = (await chats.get(key)) !== null;
  await chats.delete(key);
  await reply(
    ctx,
    registered
      ? REGISTER_MESSAGES.unregistered
      : REGISTER_MESSAGES.notRegistered,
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
  privateChat.command("register", (ctx) => register(ctx, chats, ctx.chat.id));
  privateChat.command("unregister", (ctx) =>
    unregister(ctx, chats, ctx.chat.id),
  );
  privateChat.hears("Menü", sendMenu);
  privateChat.callbackQuery(DAY_DATA, (ctx) =>
    sendDay(ctx, ctx.callbackQuery.data.slice("day:".length)),
  );
  privateChat.on("callback_query", (ctx) => ctx.answerCallbackQuery());
  privateChat.on("message", sendCurrentDay);
  return bot;
}
