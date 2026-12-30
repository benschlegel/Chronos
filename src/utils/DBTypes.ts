export type RecurrenceUnit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

export interface Recurrence {
  unit: RecurrenceUnit;
  interval: number;
  // 0 = sunday
  days?: number[];
  // with unit month, -1 = last
  nth?: number;
  // several times per day
  times?: { hour: number, minute: number }[];
  // first occurrence
  anchor: Date;
  timezone: string;
  // e.g. "9am EST"
  isFixed?: boolean;
  // intended time if skipped by dst
  time?: { hour: number, minute: number };
  // last possible date
  until?: Date;
}

export interface SentMessage {
  channelId: string;
  messageId: string;
}

export interface Nag {
  nextAt: Date;
  // original date
  dueAt: Date;
  count: number;
  pending: string[];
  // by user id or "channel"
  messages: Record<string, SentMessage>;
}

export interface CreateReminder {
  // interaction or message id
  _id: string;
  channelId: string;
  // if different from channelId
  originChannelId?: string;
  // null outside of servers
  guildId?: string | null;
  sendInOriginalChannel: boolean;
  // first entry is the owner
  receiverIds: string[];
  reminderContent: string;
  // next date if recurring
  reminderDate: Date;
  // not set for durations
  timezone?: string;
  recurrence?: Recurrence;
  isComplete: boolean;
  completedAt?: Date;
  isCanceled?: boolean;
  isModerated?: boolean;
  deliveredTo?: string[];
  isPrivate?: boolean;
  messageUrl?: string;
  mention?: string;
  untilDone?: boolean;
  earlyMinutes?: number;
  // reminderDate of the last early reminder
  earlySentFor?: Date;
  nag?: Nag;
}

export interface ParsedReminder {
  reminderContent: string;
  reminderDate: Date;
  timezone?: string;
  recurrence?: Recurrence;
}

export type ListFilter = 'dm' | 'channel';

export interface Feedback {
  // interaction id
  _id: string;
  userId: string;
  text: string;
  createdAt: Date;
}

export interface Userbase {
  _id: string;
  ids: string[];
}

export interface UserSettings {
  // user id
  _id: string;
  timezone?: string;
  canReceiveDMs?: boolean;
  isWelcomed?: boolean;
  is12Hour?: boolean;
  isPrivateByDefault?: boolean;
  isUntilDoneByDefault?: boolean;
  // e.g. "tomorrow morning"
  snoozePresets?: string[];
  summary?: {
    hour: number;
    minute: number;
    nextAt: Date;
  };
}

export type RoleMentionPolicy = 'permission' | 'nobody';

export interface GuildSettings {
  // guild id
  _id: string;
  reminderChannelId?: string;
  roleMentions?: RoleMentionPolicy;
  mentionRoleId?: string;
}
