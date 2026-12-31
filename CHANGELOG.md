# Changelog

## 2.3.1

### New features

- Shortcuts in direct messages, for phones where commands are harder to type: `list`, `upcoming`, `recent`, `settings`, `privacy`, `feedback` and `help`. Variations like `show my reminders` or `what's coming up?` work as well
- _Stop mentioning me_ button on repeating reminders, for people who are mentioned but don't take part

### Improvements

- If a direct message isn't understood, the answer mentions the shortcuts
- `/help` links to the support server and Ko-fi
- Commands sent as text, e.g. `/remindme call mom at 6pm` or `/list-reminders`, work in direct messages
- Logs don't contain IDs of users, servers and channels anymore. Usage is only counted in total, using the new metrics `chronos_commands_total` and `chronos_active_users`
- The settings of a server are deleted once the bot is removed from it, even if the bot was offline at that time
- There's no list of user IDs anymore. The number of users (`chronos_userbase`) is the number of people with saved settings or reminders instead, and `chronos_userbase_time` was removed

### Fixes

- Warnings about rate limits don't log the full address of the request anymore, which could contain IDs and temporary tokens

### Migration

- The old list of user IDs is deleted automatically. `chronos_userbase` can be lower than before, as people who only joined or listed reminders aren't counted, and it can go down once old data is deleted
- Logs written by older versions still contain user IDs and should be deleted. With docker, this happens once the container is recreated
- `docker-compose.example.yml` limits the size of logs, copy `logging` to your own `docker-compose.yml`

## 2.3.0

Version 2.3 adds more customizability, like having all settings in one place, reminders can be sent earlier and to any channel and more dates are understood.

### New features

- `/settings` with everything in one place: timezone, snooze buttons, daily summary, and new defaults for private reminders and *Remind until done*
- Additional reminder before it's due, e.g. 1 hour before. Available via the `remind-early` option of `/remindme` or behind *More*
- `channel` option for `/remindme`, to send a reminder in a different channel
- `/server-reminders` for moderators, to see and cancel reminders in the channels they moderate
- Several times per day, e.g. `take meds every day at 9am and 9pm`
- Days of the month, e.g. `pay rent on the first monday of every month` or `on the last day of every month`
- Timestamps of Discord like `<t:1798800000:F>` can be used as a date
- 12-hour clock for suggestions and when editing. On by default for timezones in the US and the Philippines
- Short message after the bot was added to a server

### Improvements

- Timezones can be found by city, country or abbreviation, e.g. `austin`, `germany` or `EST`
- Preview while typing for long reminders
- *Remind me as well* mentions if the reminder is sent in the channel instead of via DM from now on
- *Remind me about this* uses the file name for messages that only contain a file

### Fixes

- `every day at 9am and 9pm` ignored the second time and added it to the text
- `on the third of every month` works, the same as `on the 3rd`. Before, the day was ignored
- `between 9am and 5pm` and several times without repeating, e.g. `tomorrow at 9am and 9pm`, lead to an explanation. Before, only the first time was used

### Migration

- No manual steps required, existing reminders and buttons still work
- `/timezone EST` follows daylight saving time now, the same as New York
- A channel chosen with the `channel` option is used even if there's a default channel in `/server-settings`. The person still needs permission to write there

### Known limitations

- Early reminders are skipped if the bot was offline for more than 5 minutes at that time
- Several times per day and days like *first monday* can't be combined with a different timezone, e.g. `9am and 9pm EST`

## 2.2.0

Version 2.2 improves clarity. Reminders are easier to read, messages only show the buttons you need most of the time and dates are understood in more cases.

### New features

- `private` option for `/remindme`, to hide a reminder from everyone else in the channel
- Moderators with the permission *Manage Messages* can cancel reminders of others in their channels
- `/privacy` to see what's stored about you, and to delete it. Reminders you share are handed over to the next person who joined
- `/feedback` to share ideas and problems, up to 3 times a day. Also available as button in `/help`
- Moving existing reminders along with `/timezone`, so 9am stays 9am. Optional, and only for reminders that are just for you
- `show` option for `/list-reminders`, to only include direct messages or reminders in channels
- Links to the [wiki](https://chronos.bschlegel.com/docs/) where they're needed: when a date isn't understood, below the options of a reminder, in an empty list, in the welcome message, `/help` and `/server-settings`
- Durations like `in 2h45`

### Improvements

- New look for due reminders. It now looks like a card similar to the one after creating a reminder, with a large text and the next date if it repeats
- Consistent buttons for due reminders. *Done* comes first, followed by *Snooze 10 min*
- Date and time can be separated by text, e.g. `friday game night at 8pm`
- Fewer buttons. *Edit* and *Cancel* are always visible, everything else is behind *More*. It stays open, to change several options at once
- A single *Snooze* button if several people are reminded, which leads to your own snooze presets
- Exact remaining time in direct messages and private messages, e.g. `in 2 hours 45 minutes` instead of `in 3 hours`
- `send-to` option for `/remindme` with the choices *Direct message* and *This channel*, instead of `deliver-in-dm`
- Exact date on reminders that are late
- If a date isn't understood, the error message contains what you wrote, so it isn't lost

### Fixes

- `game night friday at 8pm` reminds you of "game night" on Friday now. Before, `night` was used as the date and `friday` was ignored. The same applies to `morning`, `afternoon` and `evening`
- `3/4` is April 3rd now, unless your timezone is in the US or the Philippines. Before, it was always March 4th
- `4.3.2027` is March 4th now, no matter where you are. Before, it was April 3rd. 4/3/2027 still depends on your timezone.
- Dates with a short year like `4.3.27` work now. Before, they were ignored
- `today call mom at 5pm` works now. Before, it was rejected because only `today` was used as the date
- Leftover words after `in the evening` and punctuation around dates
- Reminders being sent again after they were canceled at the same moment

### Migration

- No manual steps required, existing reminders and buttons still work
- Use `send-to:This channel` instead of `deliver-in-dm:False`
- Dates like `3/4` start with the day now, unless your timezone is in the US or the Philippines. Existing reminders stay the same
- One-time reminders created before this version can't be moved to another timezone, because it wasn't saved
- A time of day on its own needs `this`, `in the` or `at`, e.g. `call mom this evening` instead of `call mom evening`

### Known limitations

- Up to 200 active reminders per user
- The remaining time in direct messages doesn't change after the message was sent

### Development

- Tests, type checks and linting on GitHub

## 2.1.0

Version 2.1 is about what happens after a reminder was created: repeating reminders can end or skip a date, important ones keep asking until they're done, and finished ones can be brought back.

### New features

- End dates for repeating reminders, e.g. `standup every weekday at 9:30 until june` or `take antibiotics every day for 2 weeks`
- *Skip next* for repeating reminders, without canceling the rest
- *Remind until done*: sends a reminder again every 10 minutes until *Done* is pressed, for up to two hours. Available as button or via the `until-done` option of `/remindme`
- Undo for *Done*
- *Recently done* in `/list-reminders`, to snooze or restore reminders of the last 7 days
- `/snooze-presets` for personal snooze buttons, e.g. `tomorrow morning`
- `/help` with an overview of the main features, also by sending `help` as a direct message
- Welcome message after the first reminder, to choose a timezone

### Improvements

- Much faster suggestions while typing, dates are calculated in well under a millisecond
- Fewer database queries: reminders and settings are kept in memory for a short time, so typing and browsing lists rarely need the database
- New layout for reminders and lists, with a button next to each reminder instead of a menu
- Readable icons on the *Done* and *Cancel* buttons
- `tomorrow morning` now means 8am instead of 6am, the same as `every morning`

### Fixes

- `/show-reminder` opening the wrong reminder if another one was sent while choosing

### Migration

- No manual steps required, existing reminders and buttons still work
- The bot has to be the only one changing its database while it's running. Manual changes can take up to 10 minutes to be noticed

### Known limitations

- Personal snooze buttons are only used for messages to a single person

## 2.0.0

Version 2 turns Chronos from a work in progress into a reliable, feature rich reminder bot. The main goals were to never silently lose a reminder, to support local time zones, improve natural language parsing, and to make reminders easy to manage after they've been created.

### New features

- Repeating reminders, e.g. `standup every weekday at 9:30`
- Personal timezones via `/timezone`
- Snoozing of due reminders, with presets or a custom time
- Editing of text, date and repetition
- Undo for canceled reminders
- "Remind me about this" in the context menu of messages
- `/daily-summary` with upcoming reminders, optionally as a daily DM
- `/server-settings` for a default reminder channel and role mention rules
- Installation to a user account, for use in servers and group chats without the bot
- Date preview and suggested times while typing in `/remindme`
- `deliver-in-dm` option for `/remindme`
- Reminder search in `/show-reminder`
- Reminder selection directly from `/list-reminders`

### Improvements

- Check for due reminders every 5 seconds instead of every minute
- Retries for up to 24 hours during temporary outages
- DM as fallback for unavailable channels, and the other way around
- Note on reminders that are sent late
- Clearer error messages, with examples for dates that aren't understood
- Redesigned reminder messages and lists, with dates in the viewer's local time
- Graceful shutdown, without interrupting reminders that are being sent
- Database indexes for faster lookups

### Fixes

- One unavailable channel blocking other due reminders
- Missing reminders for some recipients after a partially failed DM delivery
- Reminders accepted for dates in the past
- Wrong times for reminders scheduled across a daylight saving change
- Broken role mentions
- Startup failure if the metrics port is unavailable
- Error details missing from logs

### Privacy and permissions

- `/list-reminders` and `/show-reminder` only visible to the user
- Role mentions limited to members with permission to use them
- Channel delivery only selectable by members with write access, except for the server's default channel
- Reminders for several people only removable by their creator
- No more privileged intents (message content, server members)

### Migration

- No manual database migration, existing reminders and buttons still supported
- Bun 1.3 or newer and MongoDB 4.4 or newer required
- `CLIENT_ID` no longer needed
- Metrics off by default, `METRICS_PORT=80` for the previous behavior
- Default timezone taken from the host, `DEFAULT_TIMEZONE` or `TZ` to override
- *User Install* to be enabled in the Discord developer portal for use without the bot in the server
- `.env.development` no longer copied into the Docker image, variables to be passed at runtime (see `docker-compose.example.yml`)
- App files moved to `/app` in the Docker image, relevant for custom volume mounts

### Known limitations

- No end date for repeating reminders
- At least 15 minutes between repetitions
- Up to 50 people per reminder

### Development

- Major dependency upgrades, including MongoDB driver, ESLint, TypeScript and Vitest
- New tests for date parsing, repetition, delivery and Discord interactions
- New `typecheck` and `lint` scripts
- `.env.example` and `docker-compose.example.yml` as setup templates
- Smaller production Docker image without development dependencies
- Bun lockfile only, `yarn.lock` removed
