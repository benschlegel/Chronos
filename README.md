<h1 align="center">Chronos</h1>
<h2 align="center">A discord bot that handles reminders using natural language parsing.</h2>
<br>
<p align="center">
  <img src="images/logo.png" width=750 />
</p>


---

## Usage

*This project is a work in progress, not fully functional yet*

## Project structure

This project uses [bun](https://bun.sh/) as a runtime and package manager. This has the benefit that `.ts` files can be run natively without need for a compilation step. It can also be run as a docker container (assuming you provide valid environment variables).

## Dev setup

First, make sure you have [bun](https://bun.sh/docs/installation) installed. The easiest way to do this is via npm, but alternative ways are provided in the [docs](https://bun.sh/docs/installation).

```bash
npm install -g bun
```

Next, install the dependencies using


```bash
bun install
```

To start the project in dev mode, you can now run

```bash
bun start
```

If this throws a `permission denied` error for you, check the [Common issues](#common-issues) section.

You should now see the bot come online and start logging to the console:

To start the bot using the production environment, you can run

```bash
bun run bot
```

### Environment

To set up your bot, Chronos uses environment variables. Using bun, those can be read by creating a `.env` and `.env.development` in the root folder of the project. The following environment variables should be set to make sure the bot is working:

| Key       | Value                                        |
| --------- | -------------------------------------------  |
| TOKEN     | Discord token for your bot                   |
| CLIENT_ID | Discord bot client id                        |
| MONGO_URI | Valid URI hosting a mongodb instance         |
| DEV       | (Optional) set "true" to use separate dev db |

More information can be found on how to set up the `.env` files can be found in the [bun docs](https://bun.sh/docs/runtime/env#setting-environment-variables).

## Tests

_coming soon_


## Common issues

### Permission denied
If you get an `EACCES: permission denied 0.0.0.0:80` error like shown below, you're experiencing a Unix issue where non-priviledged users can't listen to reserved ports.

![Image showing error](images/docs/permission-denied.png)

To fix this, you can either run as sudo (not recommended)

```shell
sudo bun start
```

Or use `libcap2-bin`:

```shell
sudo apt-get install libcap2-bin
sudo setcap cap_net_bind_service=+ep `readlink -f \`which bun\``
```

Afterwards, running `bun start` should work. More infos on this issue can be found [here](https://stackoverflow.com/questions/60372618/nodejs-listen-eacces-permission-denied-0-0-0-080).
