// The parts of the Workers runtime types the bot uses. The generated `worker-configuration.d.ts`
// leaves the runtime types out, since they clash with `@types/node` (ADR 0002).

/** A Workers KV namespace, reduced to the methods the bot uses. */
interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    cursor?: string;
  }): Promise<
    | { keys: { name: string }[]; list_complete: false; cursor: string }
    | { keys: { name: string }[]; list_complete: true }
  >;
}

/** The event passed to the Worker's `scheduled` handler by a Cron Trigger. */
interface ScheduledController {
  readonly scheduledTime: number;
  readonly cron: string;
}

/** The context of a Worker invocation, reduced to the method the Worker uses. */
interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}
