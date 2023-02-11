export interface CreateChoice {
  // message id
  _id: string;
  choiceTitle: string;
  isComplete?: boolean;
  finalChoice?: string;
  choices?: string[];
}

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
}

export interface Choice {
  updateId: string;
  name: string;
}
