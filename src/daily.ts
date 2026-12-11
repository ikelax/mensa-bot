// Part of the imperative shell (DESIGN.md): sends the daily meal plans.
import { GrammyError, type Api } from "grammy/web";

import { KEYBOARD } from "./bot.ts";
import {
  allClosed,
  berlinTime,
  dayStates,
  mealPlanMessage,
  sendsDailyMealPlans,
} from "./core.ts";
import { fetchMealPlans } from "./mensaar.ts";

/** All keys of `chats`, i.e. the IDs of the registered chats. */
async function registeredChats(chats: KVNamespace): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await chats.list(cursor === undefined ? {} : { cursor });
    ids.push(...page.keys.map(({ name }) => name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor !== undefined);
  return ids;
}

/**
 * Handles a Cron Trigger: if it is the trigger for 08:00 in Germany (there is one each for summer
 * and winter time), sends today's meal plan message to every registered chat
 * (docs/spec/daily-meal-plans.md).
 */
export async function handleCron(
  api: Api,
  chats: KVNamespace,
  { cron, scheduledTime }: ScheduledController,
): Promise<void> {
  if (!sendsDailyMealPlans(cron, scheduledTime)) {
    return;
  }
  const plans = await fetchMealPlans();
  if (plans === undefined) {
    return;
  }
  const today = berlinTime(scheduledTime).date;
  const states = dayStates(plans, today);
  if (allClosed(states)) {
    return;
  }
  const blocks = mealPlanMessage(today, today, states);
  for (const id of await registeredChats(chats)) {
    try {
      await api.sendRichMessage(id, { blocks }, { reply_markup: KEYBOARD });
    } catch (error) {
      // 403: the user blocked the bot or deleted their account.
      if (error instanceof GrammyError && error.error_code === 403) {
        try {
          await chats.delete(id);
        } catch (deleteError) {
          console.error("could not unregister", id, deleteError);
        }
      } else {
        console.error("could not send the daily meal plans to", id, error);
      }
    }
  }
}
