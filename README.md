# mensa-bot

Telegram bot for the meal plans of the canteens at Saarland University: Mensa/Mensacafe, Cafe
Barista and Mensagarten, taken from [Mensaar](https://mensaar.de). Write it a message and it
replies with the current meal plans; with **Menü** you choose a day, and with `/register` you get
the meal plans every weekday at 8:00. In any chat, type the bot's username to share a day's meal
plans. Full behaviour: [docs/SPEC.md](docs/SPEC.md) and [docs/spec/](docs/spec/), how it's
built: [docs/DESIGN.md](docs/DESIGN.md).

Runs on [Cloudflare Workers](https://developers.cloudflare.com/workers/) and receives updates
via a webhook. Built with TypeScript and [grammY](https://grammy.dev).

## Requirements

- Node.js 26 and npm
- A Cloudflare account (the free plan is enough)
- A bot from [@BotFather](https://t.me/BotFather); for local testing a second one, see [Bots](#bots)

## Bots

The Worker needs a **production bot**. For [local testing](#local-testing), create a second
**test bot**. A webhook is set per bot, so testing never affects the production bot.

To create a bot, open [@BotFather](https://t.me/BotFather) in Telegram, send `/newbot`, choose a
name and a username (it must end in `bot`) and copy the token. More in the
[Telegram docs](https://core.telegram.org/bots/features#creating-a-new-bot).

Enable inline mode for each bot: send `/setinline` to @BotFather, choose the bot and enter a
placeholder (e.g. `Tag wählen`). The Bot API can't do this.

Generate a webhook secret for each bot with

```sh
openssl rand -hex 32
```

## Configuration

| Variable         | Where                                      | Purpose                                                                  |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| `BOT_TOKEN`      | `.prod.vars`, `.dev.vars`                  | Bot token from @BotFather                                                |
| `WEBHOOK_SECRET` | `.prod.vars`, `.dev.vars`                  | Secret Telegram sends with every update (1-256 chars: `A-Z a-z 0-9 _ -`) |
| `WEBHOOK_URL`    | `.prod.vars`, `.dev.vars` (only for setup) | URL Telegram sends updates to                                            |

- `.prod.vars`: the production bot. The Worker URL as `WEBHOOK_URL`. Copy from
  `.prod.vars.example`.
- `.dev.vars`: the test bot, for `npm run dev`. The tunnel URL as `WEBHOOK_URL`. Copy from
  `.dev.vars.example`.

Both files are gitignored.

The registered chats are stored in the KV namespace bound as `CHATS` (`wrangler.jsonc`). Wrangler
creates it on the first deployment; locally, `npm run dev` simulates it.

## Deployment

Fill in `.prod.vars` with the production bot's token and webhook secret; `WEBHOOK_URL` can stay
a placeholder for the first deployment. Then:

```sh
npm install
npx wrangler login
npm run deploy
```

`npm run deploy` uploads the values from `.prod.vars` as Worker secrets and prints the Worker's
URL. Put it into `WEBHOOK_URL` in `.prod.vars`, then run once:

```sh
npm run setup:prod
```

This sets the webhook, the command menu and the bot's descriptions. Run it again only when one
of them changes (e.g. a new `WEBHOOK_SECRET` or a changed description).

The daily meal plans are sent by Cron Triggers (`triggers` in `wrangler.jsonc`), which
`npm run deploy` sets up as well.

## Development

| Task                   | Command                                                 |
| ---------------------- | ------------------------------------------------------- |
| Run locally            | `npm run dev`                                           |
| Type check             | `npm run typecheck`                                     |
| Regenerate `Env` types | `npm run types`                                         |
| Lint (fix)             | `npm run lint` (`npm run lint:fix`)                     |
| Format (check)         | `npm run format` (`npm run format:check`)               |
| Tests (with coverage)  | `npm test` (`npm run test:coverage`)                    |
| Mutation testing       | `npm run test:mutation` (report in `reports/mutation/`) |

`npm run dev` serves the Worker locally with the values from `.dev.vars`. To try it with
Telegram, see [Local testing](#local-testing); tests need neither Telegram nor Mensaar. They use
Mensaar responses recorded in `tests/fixtures/`.

Run `npm run types` after changing `wrangler.jsonc`; it regenerates `worker-configuration.d.ts`.

Design decisions are in [docs/adr/](docs/adr/).

## Local testing

Telegram needs a public https URL to send updates to. A
[quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) with
`cloudflared` ([downloads](https://developers.cloudflare.com/tunnel/downloads/)) provides one
without an account.

1. Start the Worker locally (it listens on `http://localhost:8787`):

   ```sh
   npm run dev
   ```

2. In a second terminal, start the tunnel. It prints a temporary
   `https://….trycloudflare.com` URL:

   ```sh
   cloudflared tunnel --url http://localhost:8787
   ```

3. Put that URL into `WEBHOOK_URL` in `.dev.vars` and run `npm run setup`. The quick tunnel's URL
   changes on every start, so repeat this step each time.
4. Write to the test bot in Telegram. Changes to the code are reloaded by `npm run dev`.

To try the daily meal plans, send `/register` to the test bot and, while `npm run dev` runs,
invoke the Cron Trigger for the time Germany has now. Only that trigger sends
([ADR 0003](docs/adr/0003-daily-meal-plans.md)).

```sh
# Winter time; in summer time, use cron=0+6+*+*+MON-FRI
curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=0+7+*+*+MON-FRI"
```

## License

[MIT](LICENSE)
