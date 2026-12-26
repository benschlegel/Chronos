export type RecurrenceUnit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

export interface Recurrence {
  unit: RecurrenceUnit;
  // e.g. 2 for "every 2 weeks"
  interval: number;
  // Days of the week (0 = sunday), only used for weeks
  days?: number[];
  // First occurrence, all others are based on it
  anchor: Date;
  // Clock times should stay the same if the clocks change
  timezone: string;
  // Only set if the clocks skip this time on the day of the anchor, which is an hour off in that case
  time?: { hour: number, minute: number };
  // Last moment the reminder can be due, repeats forever if not set
  until?: Date;
}

export interface SentMessage {
  channelId: string;
  messageId: string;
}

/** A reminder that was sent, but not marked as done yet */
export interface Nag {
  nextAt: Date;
  // When the reminder was due, recurring reminders already contain their next date
  dueAt: Date;
  count: number;
  // Receivers who haven't reacted yet
  pending: string[];
  // Latest message by user id (or 'channel'), gets replaced by the next one
  messages: Record<string, SentMessage>;
}

export interface CreateReminder {
  // interaction/message id (reminders created before v2 always use the id of the bot reply)
  _id: string;
  // Channel to send the reminder in
  channelId: string;
  // Where the reminder was created, if it's sent in the default channel of the server instead
  originChannelId?: string;
  // null if created in DMs or without the bot being in the server, not set for reminders created before v2
  guildId?: string | null;
  sendInOriginalChannel: boolean;
  // First entry is the owner
  receiverIds: string[];
  reminderContent: string;
  // Next date for recurring reminders
  reminderDate: Date;
  recurrence?: Recurrence;
  isComplete: boolean;
  // When the reminder was sent/canceled, used to clean up old reminders
  completedAt?: Date;
  isCanceled?: boolean;
  // Receivers that already got a DM, in case sending to others has to be retried
  deliveredTo?: string[];
  // Reminder was created without anyone else seeing it
  isPrivate?: boolean;
  // Message the reminder is about
  messageUrl?: string;
  mention?: string;
  // Remind again until the receivers press "Done"
  untilDone?: boolean;
  // Only set while waiting for "Done"
  nag?: Nag;
}

export interface ParsedReminder {
  reminderContent: string;
  reminderDate: Date;
  recurrence?: Recurrence;
}

export interface Userbase {
  _id: string;
  ids: string[];
}

export interface UserSettings {
  // user id
  _id: string;
  timezone?: string;
  // The user received a DM before. Not guaranteed if they don't share a server with the bot
  canReceiveDMs?: boolean;
  // The user was asked for their timezone
  isWelcomed?: boolean;
  // Texts like "tomorrow morning", empty if the defaults should be used
  snoozePresets?: string[];
  // Only set if the user enabled the daily summary
  summary?: {
    hour: number;
    minute: number;
    nextAt: Date;
  };
}

// 'permission': same as in discord, 'nobody': role mentions are disabled
export type RoleMentionPolicy = 'permission' | 'nobody';

export interface GuildSettings {
  // guild id
  _id: string;
  // Channel reminders get sent in, instead of where they were created
  reminderChannelId?: string;
  roleMentions?: RoleMentionPolicy;
  // Members with this role can always mention roles
  mentionRoleId?: string;
}
