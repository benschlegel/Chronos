export interface CreateReminder {
  // message id
  _id: string;
  channelId: string;
  sendInOriginalChannel: boolean;
  receiverIds: string[];
  reminderContent: string;
  reminderDate: Date;
  isComplete: boolean;
  description?: string;
  mention?: string;
}

// Temporary reminder
export interface TempReminder {
  reminderContent: string;
  reminderDate: Date;
}

// used for testing
export interface DummyCreateReminder {
  channelId: string;
  sendInOriginalChannel: boolean;
  receiverIds: string[];
  reminderContent?: string;
  reminderDate: Date;
  isComplete: boolean;
  description?: string;
  mention?: string;
}

export interface Userbase {
  _id: string;
  ids: string[];
}
