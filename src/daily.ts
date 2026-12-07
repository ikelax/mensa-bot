import { GrammyError, type Api } from "grammy/web";

import { KEYBOARD } from "./bot.ts";
import {
  allClosed,
  berlinTime,
  fetchMealPlans,
  mealPlanMessage,
} from "./mealplans.ts";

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
 * Sends today's meal plan message to every registered chat if it is 08:00 in Europe/Berlin
 * (SPEC.md, "Daily meal plans"). The Cron Triggers run at 06:00 and 07:00 UTC, so only one
 * of the two runs sends.
 */
export async function sendDailyMealPlans(
  api: Api,
  chats: KVNamespace,
  now: number,
): Promise<void> {
  const { date, time } = berlinTime(now);
  if (!time.startsWith("08:")) {
    return;
  }
  const plans = await fetchMealPlans();
  if (plans === undefined || allClosed(plans, date)) {
    return;
  }
  const blocks = mealPlanMessage(plans, date, now);
  for (const id of await registeredChats(chats)) {
    try {
      await api.sendRichMessage(id, { blocks }, { reply_markup: KEYBOARD });
    } catch (error) {
      // 403: the user blocked the bot or deleted their account.
      if (error instanceof GrammyError && error.error_code === 403) {
        await chats.delete(id);
      } else {
        console.error("could not send the daily meal plans to", id, error);
      }
    }
  }
}
