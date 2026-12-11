// Part of the imperative shell (DESIGN.md): fetches the meal plans from Mensaar.
import { CANTEENS, parseDays, type MealPlans } from "./core.ts";

const API = "https://mensaar.de/api/2/TFtD8CTykAXXwrW4WBU4/1/de/getMenu/";

/**
 * After this many milliseconds, Mensaar counts as not reachable. Short enough that an update
 * still fits into grammY's webhook timeout (src/index.ts).
 */
const TIMEOUT = 3_000;

/**
 * Fetches the meal plans of the three canteens in parallel. If Mensaar can't be reached or sends
 * something that is not a meal plan, the error is logged and the result is `undefined` (SPEC.md,
 * "Errors").
 */
export async function fetchMealPlans(): Promise<MealPlans | undefined> {
  try {
    return await Promise.all(
      CANTEENS.map(async (canteen) => {
        const response = await fetch(API + canteen.id, {
          signal: AbortSignal.timeout(TIMEOUT),
        });
        if (!response.ok) {
          throw new Error(
            `Mensaar answered with ${String(response.status)} for ${canteen.id}`,
          );
        }
        const result = parseDays(await response.json());
        if (!result.success) {
          throw new Error(
            `Mensaar sent no valid meal plan for ${canteen.id}:\n${result.invalid}`,
          );
        }
        return { canteen, days: result.days };
      }),
    );
  } catch (error) {
    console.error("could not fetch the meal plans from Mensaar", error);
    return undefined;
  }
}
