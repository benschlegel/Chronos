<h3 align="center">
  <img src="images/banner-readme.png" width="600" alt="Chronos"/><br/>
  <br/>
  A Discord bot that lets you set reminders using natural language.
</h3>

<h6 align="center">
  <a href="#showcase">Showcase</a>
  ·
  <a href="#features">Features</a>
  ·
  <a href="#commands">Commands</a>
  ·
  <a href="#self-hosting">Self-hosting</a>
  ·
  <a href="#development">Development</a>
</h6>

<p align="center">
  <a href="https://github.com/benschlegel/Chronos/stargazers">
    <img alt="Stargazers" src="https://img.shields.io/github/stars/benschlegel/Chronos?style=for-the-badge&logo=starship&color=C9CBFF&logoColor=D9E0EE&labelColor=302D41"/></a>
  <a href="https://github.com/benschlegel/Chronos/issues">
    <img alt="Issues" src="https://img.shields.io/github/issues/benschlegel/Chronos?style=for-the-badge&logo=gitbook&color=B5E8E0&logoColor=D9E0EE&labelColor=302D41"/></a>
  <a href="https://github.com/benschlegel/Chronos/graphs/contributors">
    <img alt="Contributors" src="https://img.shields.io/github/contributors/benschlegel/Chronos?logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNEOUUwRUUiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBjbGFzcz0ibHVjaWRlIGx1Y2lkZS11c2VyIj48cGF0aCBkPSJNMTkgMjF2LTJhNCA0IDAgMCAwLTQtNEg5YTQgNCAwIDAgMC00IDR2MiIvPjxjaXJjbGUgY3g9IjEyIiBjeT0iNyIgcj0iNCIvPjwvc3ZnPg==&logoColor=fff&style=for-the-badge&labelColor=302D41&color=7dc4e4"/></a>
  <br/>
  <a href="https://github.com/benschlegel/Chronos/actions/workflows/tests.yml">
    <img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/benschlegel/Chronos/tests.yml?branch=main&style=for-the-badge&logo=githubactions&label=Tests&logoColor=D9E0EE&labelColor=302D41"/></a>
  <a href="https://chronos.bschlegel.com/docs/">
    <img alt="Read the wiki" src="https://img.shields.io/badge/Read%20the%20Wiki-000?logo=gitbook&logoColor=D9E0EE&style=for-the-badge&labelColor=302D41&color=eed49f"/></a>
  <a href="https://discord.com/oauth2/authorize?client_id=1585814307365462048">
    <img alt="Add to Discord" src="https://img.shields.io/badge/Add%20to%20Discord-000?logo=discord&logoColor=D9E0EE&style=for-the-badge&labelColor=302D41&color=5865F2"/></a>
</p>

## Showcase

![Showcase (creating a reminder in Discord and receiving it)](images/demo.gif)

## Features

- 💬 Write it like you'd say it, e.g. `water plants tomorrow at 6pm`, with a preview while typing
- 🔁 Repeating reminders, e.g. `standup every weekday at 9:30 until june`
- 💤 Snooze with one click, using your own presets
- 🔔 *Remind until done* for important things
- 👥 Join the reminders of others, mention a whole role, or keep it private
- 🌍 Your timezone, even if the clocks change
- 📱 Works in servers, direct messages and (if added to your account) every other chat
- 🕵 No privileged intents, Chronos can't read the messages in your server

## Commands

| Command | What it does |
| --- | --- |
| [`/remindme`](https://chronos.bschlegel.com/docs/commands/remindme/) | Creates a reminder. You can also send the text to the bot as a direct message |
| [Remind me about this](https://chronos.bschlegel.com/docs/commands/remind-me-about-this/) | Right-click a message → Apps, to be reminded of it |
| [`/list-reminders`](https://chronos.bschlegel.com/docs/commands/list-reminders/) | Shows your reminders, to edit, skip, cancel or restore them |
| [`/show-reminder`](https://chronos.bschlegel.com/docs/commands/show-reminder/) | Searches for a single reminder |
| [`/daily-summary`](https://chronos.bschlegel.com/docs/commands/daily-summary/) | Shows what's coming up, once or every day |
| [`/timezone`](https://chronos.bschlegel.com/docs/commands/timezone/) | Sets your timezone, so 9am is *your* 9am |
| [`/snooze-presets`](https://chronos.bschlegel.com/docs/commands/snooze-presets/) | Sets your own snooze buttons |
| [`/server-settings`](https://chronos.bschlegel.com/docs/commands/server-settings/) | For admins: a channel for reminders, and who can mention roles |
| [`/feedback`](https://chronos.bschlegel.com/docs/commands/feedback/) | Shares an idea or a problem with whoever hosts the bot |
| [`/privacy`](https://chronos.bschlegel.com/docs/commands/privacy/) | Shows what's stored about you, and deletes it if you want to |
| [`/help`](https://chronos.bschlegel.com/docs/commands/help/) | A quick overview |

Everything else is in the [wiki](https://chronos.bschlegel.com/docs/), like [all dates that are understood](https://chronos.bschlegel.com/docs/dates-and-times/).

## Self-hosting

This project uses [bun](https://bun.sh/) (1.3 or newer) as a runtime and package manager, `.ts` files run without a compilation step. You also need a MongoDB server (4.4 or newer), which is included if you use docker.

### 1. Discord application

Create an application in the [developer portal](https://discord.com/developers/applications), then go through these pages:

1. **General Information:** upload `images/icon.png` as icon and add links to your terms of service and privacy policy. The description is displayed as the bio of the bot, so it's a good place for a link to the [wiki](https://chronos.bschlegel.com/docs/).
2. **Installation:** enable *User Install* and *Guild Install*, and use the *Discord Provided Link*. Default install settings:
   - User Install: `applications.commands`
   - Guild Install: `applications.commands` and `bot`, with the permissions View Channels, Send Messages, Send Messages in Threads and Embed Links. Add *Mention Everyone* if reminders should be able to mention roles.
3. **Bot:** upload `images/icon.png` as avatar and `images/banner.png` as banner, then copy the token (*Reset Token*). No privileged intents are required.

Open the install link to add the bot to a server or to your account. If it's only installed to your account, reminders are always private and sent via DM.

### 2. Environment

Copy `.env.example` to `.env.development` (used by `bun start`) and/or `.env` (used by `bun run bot` and docker) and fill in the values.

| Key              | Value                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------- |
| TOKEN            | Discord token for your bot                                                            |
| MONGO_URI        | Valid URI hosting a mongodb instance                                                  |
| DEV              | (Optional) set "true" in `.env.development` to use a separate dev db, never in `.env` |
| DEFAULT_TIMEZONE | (Optional) timezone for users that haven't used `/timezone`, defaults to the host's   |
| METRICS_PORT     | (Optional) serves metrics for Prometheus at `/metrics`. There's no login, so don't make this port public |

### 3. Start

Using docker, including a database:

```bash
cp docker-compose.example.yml docker-compose.yml
docker compose up -d --build
```

This starts with an empty database. If you already have one, remove `MONGO_URI` from `docker-compose.yml` to use the one in your `.env`.

Or without docker:

```bash
bun install
bun start        # development, uses .env.development
bun run bot      # production, uses .env
```

Commands are registered automatically when the bot starts. It only connects to Discord by itself, so you don't have to open any ports.

### 4. Read feedback

Everything sent using `/feedback` is saved in the collection `feedback`:

```bash
docker exec chronos-mongo mongosh Chronos --quiet --eval "db.feedback.find().sort({ createdAt: -1 })"
```

## Development

```bash
bun run test       # uses a temporary database, downloads MongoDB on first use
bun run typecheck
bun run lint
```

The tests in `tests/` run the real discord.js and only replace its HTTP requests, so no token is required. All three also run on GitHub for every push to `main` and every pull request.

The website and wiki are in a separate repository, [chronos-pages](https://github.com/benschlegel/chronos-pages).

## Common issues

### Permission denied

This only affects you if you set `METRICS_PORT` to a port below 1024. If you get an `EACCES: permission denied 0.0.0.0:80` error like shown below, you're experiencing a Unix issue where non-privileged users can't listen to reserved ports. The bot keeps running, but without metrics.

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

## License

[AGPL-3.0](LICENSE.md). Dates are understood with the help of [chrono](https://github.com/wanasit/chrono). Not affiliated with Discord.

## Sponsor

If you like this project, you can support me here

<a href="https://ko-fi.com/bschlegel">
  <img alt="Link to Ko-fi" src="https://img.shields.io/badge/Buy%20Me%20A%20Coffee-000?logo=kofi&logoColor=D9E0EE&style=for-the-badge&labelColor=302D41&color=f5a97f"/></a>
