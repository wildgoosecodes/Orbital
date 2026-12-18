export interface ChangelogFeature {
  title: string;
  description: string;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  features: ChangelogFeature[];
}

/** Newest first. Add a new entry here whenever a shipped batch of work is worth telling users about. */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.6',
    date: '2026-12-18',
    features: [
      {
        title: 'Orbital AI is the app',
        description:
          'Orbital opens straight into a conversation now. Ask for what you need, and it shows your tasks, goals, streaks, schedule, and weekly progress right in the chat.',
      },
      {
        title: 'Everything else is Ctrl+K away',
        description:
          'Press Ctrl+K (⌘K on Mac) to open Tasks, Calendar, Habits, Goals, or Now & Later, jump back to a chat, or change settings. You can also just say "show my calendar".',
      },
      {
        title: 'You stay in control',
        description:
          'Before Orbital creates, changes, or deletes anything, it shows exactly what it will do and waits for you to confirm. Prefer it to just act? Say "just do it", or turn on "Let Orbital act without asking" in your profile.',
      },
      {
        title: 'Chats you can come back to',
        description:
          'Conversations are kept for 7 days after your last message. Star one to keep it for good.',
      },
    ],
  },
  {
    version: '0.5',
    date: '2026-10-01',
    features: [
      {
        title: 'Talk to Orbital',
        description:
          'Tap "Just ask me anything" and talk. Orbital now answers in a real voice, comes alive while it listens and thinks, and you can tap to interrupt it any time.',
      },
      {
        title: 'A calm co-pilot',
        description:
          "Orbital has a personality now — warm, steady, and direct. It helps you find the next step, and when something slips it adjusts the plan instead of judging it.",
      },
      {
        title: 'Smarter planning',
        description:
          "Describe something you want to do and Orbital helps shape it into a clear, realistic goal with first steps — and checks your schedule before suggesting a time.",
      },
      {
        title: 'Goals, simplified',
        description:
          "The Yearly Goal Tree is gone — every goal now lives in the Goals tab. Anything you'd built in the tree is still there.",
      },
    ],
  },
  {
    version: '0.4',
    date: '2026-09-05',
    features: [
      {
        title: 'A new home screen: Focus',
        description:
          "Orbital's home screen now shows just one thing to work on right now, with a quiet look at what's next — plus a full-screen Focus Mode with a timer for actually doing the work.",
      },
      {
        title: 'A dedicated Goals tab',
        description:
          'Every goal is now built from tasks — progress is measured by what you\'ve actually completed, not a manual guess.',
      },
      {
        title: 'Goal deadlines',
        description: "Give any goal a deadline and see it flagged if it slips past.",
      },
      {
        title: 'Link goals to your Year Goal Tree',
        description: 'Connect a goal straight to a bigger Year Goal without needing a milestone in between.',
      },
    ],
  },
  {
    version: '0.3',
    date: '2026-07-29',
    features: [
      {
        title: 'Calendar events',
        description: 'Add, edit, and delete timed events (not just tasks) on the Calendar tab, with a merged day overview.',
      },
      {
        title: 'Event reminders',
        description: 'Set a reminder on any event and get a push notification before it starts.',
      },
      {
        title: 'Import from Google Calendar',
        description: 'Pull your existing Google Calendar events into Orbital in one click.',
      },
      {
        title: 'Talk to your assistant',
        description: 'Tap the mic icon on the Assistant panel for a full-screen voice mode — ask a question out loud and hear it answered back.',
      },
    ],
  },
  {
    version: '0.2',
    date: '2026-07-26',
    features: [
      {
        title: 'Push notifications',
        description: 'Turn on the bell icon next to your profile for a daily reminder covering tasks due today and upcoming goal deadlines.',
      },
    ],
  },
  {
    version: '0.1',
    date: '2026-07-25',
    features: [
      {
        title: 'Calendar view',
        description: 'A new Calendar tab shows your tasks on a month grid — click any day to see what\'s due and mark it done.',
      },
      {
        title: 'Add to Google Calendar',
        description: 'Tasks with a due date now have a one-click link to add them straight to your Google Calendar.',
      },
      {
        title: 'Task completion celebration',
        description: 'A little confetti and a "nice work" message when you clear every task for the day.',
      },
      {
        title: 'Edit tasks after creating them',
        description: 'Click any task to update its title, description, priority, due date, or category.',
      },
      {
        title: 'Forgot password flow',
        description: 'Reset your password from the login screen if you ever get locked out.',
      },
      {
        title: 'Faster, more reliable AI assistant',
        description: 'The assistant now retries automatically if it gets busy, so a rate limit blip won\'t interrupt your conversation.',
      },
    ],
  },
];

const SEEN_KEY = 'orbital.whatsnew.lastSeenVersion';

export function hasUnseenChangelog(): boolean {
  return localStorage.getItem(SEEN_KEY) !== CHANGELOG[0]?.version;
}

export function markChangelogSeen(): void {
  localStorage.setItem(SEEN_KEY, CHANGELOG[0]?.version ?? '');
}
