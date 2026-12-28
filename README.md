<h1 align="center">Chronos</h1>
<h2 align="center">A discord bot that handles reminders using natural language parsing.</h2>
<br>
<p align="center">
  <img src="images/logo.png" width=750 />
</p>


---

## Usage

| Command | What it does |
| --- | --- |
| `/remindme` | Creates a reminder, e.g. `water plants tomorrow at 6pm`. Previews the date while you type and suggests times if there is none. |
| `/remindme` with *every* | Repeats a reminder, e.g. `standup every weekday at 9:30`, `pay rent on the 1st of every month` or `drink water every 2 hours`. |
| `/remindme` with *until* or *for* | Ends a repeating reminder, e.g. `standup every weekday at 9:30 until june` or `take antibiotics every day for 2 weeks`. |
| `/list-reminders` | Shows your reminders (only visible to you). Open one to edit, skip or cancel it. *Recently done* brings back reminders of the last 7 days. |
| `/show-reminder` | Search for a single reminder to edit or cancel it. |
| `/timezone` | Sets your timezone, so "9am" means *your* 9am. |
| `/snooze-presets` | Sets your own snooze buttons, e.g. `tomorrow morning`. |
| `/daily-summary` | `show` lists what's coming up, `enable` sends it via DM every day (off by default), `disable` stops it. |
| `/server-settings` | For members with *Manage Server*: a default channel for reminders, and who can mention roles. |
| `/help` | A quick overview of the main features. |
| Right-click a message → Apps → **Remind me about this** | Creates a private reminder that links to the message. |
| Direct message | Just write `stretch in 45 minutes` to the bot, no command required. |

Reminders can be snoozed once they're due. Others can join reminders in a channel using *Remind me as well*.

For important things, use *Remind until done* (or the `until-done` option of `/remindme`): the reminder is sent again every 10 minutes until you press *Done*, for up to two hours.

Repeating reminders without an end date continue until you cancel them, and *Skip next* leaves out a single date. If several people were reminded in a channel, only the creator can remove the message using *Done*.

Reminders can only be sent in channels you're allowed to write in, or in the default channel of the server. If a reminder can't be sent in its channel, it's sent via DM instead (and the other way around if someone has DMs disabled, without revealing private reminders). Temporary outages are retried for up to 24 hours.

## Setup

This project uses [bun](https://bun.sh/) (1.3 or newer) as a runtime and package manager, `.ts` files run without a compilation step. You also need a MongoDB server (4.4 or newer).

### 1. Discord application

Create an application in the [developer portal](https://discord.com/developers/applications), then go through these pages:

1. **General Information:** upload `images/icon.png` as icon and add a description.
2. **Installation:** enable *User Install* and *Guild Install*, and use the *Discord Provided Link*. Default install settings:
   - User Install: `applications.commands`
   - Guild Install: `applications.commands` and `bot`, with the permissions View Channels, Send Messages, Send Messages in Threads and Embed Links. Add *Mention Everyone* if reminders should be able to mention roles.
3. **Bot:** upload `images/icon.png` as avatar and `images/banner.png` as banner, then copy the token (*Reset Token*). No privileged intents are required.

Open the install link to add the bot to a server or to your account. If it's only installed to your account, reminders are always private and sent via DM.

### 2. Environment

Copy `.env.example` to `.env.development` (used by `bun start`) and/or `.env` (used by `bun run bot`) and fill in the values.

| Key              | Value                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------- |
| TOKEN            | Discord token for your bot                                                            |
| MONGO_URI        | Valid URI hosting a mongodb instance                                                  |
| DEV              | (Optional) set "true" in `.env.development` to use a separate dev db, never in `.env` |
| DEFAULT_TIMEZONE | (Optional) timezone for users that haven't used `/timezone`, defaults to the host's   |

### 3. Start

```bash
bun install
bun start        # development, uses .env.development
bun run bot      # production, uses .env
```

Commands are registered automatically when the bot starts.

To run the bot and its database using docker, copy `docker-compose.example.yml` to `docker-compose.yml`, create a `.env` and run `docker compose up -d --build`. This starts with an empty database. If you already have one, remove `MONGO_URI` from `docker-compose.yml` to use the one in your `.env`.

## Development

```bash
bun run test       # uses a temporary database, downloads MongoDB on first use
bun run typecheck
bun run lint
```

The tests in `tests/` run the real discord.js and only replace its HTTP requests, so no token is required.

## Common issues

### Permission denied
This only affects you if you set `METRICS_PORT` to a port below 1024. If you get an `EACCES: permission denied 0.0.0.0:80` error like shown below, you're experiencing a Unix issue where non-priviledged users can't listen to reserved ports. The bot keeps running, but without metrics.

![Image showing error](images/docs/permission-denied.png)

To fix this, use a higher port, run as sudo (not recommended)

```shell
sudo bun start
```

Or use `libcap2-bin`:

```shell
sudo apt-get install libcap2-bin
sudo setcap cap_net_bind_service=+ep `readlink -f \`which bun\``
```

Afterwards, running `bun start` should work. More infos on this issue can be found [here](https://stackoverflow.com/questions/60372618/nodejs-listen-eacces-permission-denied-0-0-0-080).
