export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  user_id: string;
  goal_id: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  category: string | null;
  time_block_id: string | null;
  next_action: string | null;
  estimated_minutes: number | null;
  pinned_now: boolean;
  created_at: string;
  updated_at: string;
}

export type FocusSessionStatus = 'completed' | 'abandoned';

export interface FocusSession {
  id: string;
  user_id: string;
  task_id: string | null;
  planned_minutes: number;
  started_at: string;
  ended_at: string;
  actual_minutes: number;
  status: FocusSessionStatus;
  created_at: string;
}

export interface Profile {
  id: string;
  display_name: string | null;
  city: string | null;
  onboarding_completed_at: string | null;
  block_reminders_enabled: boolean;
  agent_autonomous: boolean;
  created_at: string;
}

export type HabitFrequency = 'daily' | 'weekly';

export interface Habit {
  id: string;
  user_id: string;
  goal_id: string | null;
  name: string;
  frequency: HabitFrequency;
  target_per_period: number;
  /** Weekdays this habit is scheduled for — 0 = Sunday ... 6 = Saturday, matching Date.getDay(). */
  days_of_week: number[];
  category: string | null;
  time_block_id: string | null;
  created_at: string;
}

export interface HabitLog {
  id: string;
  habit_id: string;
  user_id: string;
  completed_on: string;
  created_at: string;
}

export type GoalPeriodType = 'weekly' | 'quarterly' | 'yearly';
export type GoalStatus = 'active' | 'completed' | 'abandoned';

export interface Goal {
  id: string;
  user_id: string;
  milestone_id: string | null;
  year_goal_id: string | null;
  title: string;
  description: string | null;
  period_type: GoalPeriodType;
  period_start: string;
  period_end: string;
  deadline: string | null;
  progress: number;
  status: GoalStatus;
  created_at: string;
  updated_at: string;
}

export type MilestoneStatus = 'pending' | 'active' | 'completed';

export interface Milestone {
  id: string;
  user_id: string;
  year_goal_id: string;
  title: string;
  description: string | null;
  target_date: string | null;
  status: MilestoneStatus;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface Event {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  location: string | null;
  start_at: string;
  end_at: string | null;
  all_day: boolean;
  priority: TaskPriority;
  reminder_minutes_before: number | null;
  reminder_sent_at: string | null;
  google_event_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TimeBlock {
  id: string;
  user_id: string;
  title: string;
  category: string | null;
  start_at: string;
  end_at: string;
  is_completed: boolean;
  transition_warning_sent_at: string | null;
  start_checkin_sent_at: string | null;
  end_review_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export type YearGoalStatus = 'active' | 'completed' | 'abandoned';

export interface YearGoal {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  year: number;
  status: YearGoalStatus;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  user_id: string;
  title: string | null;
  saved: boolean;
  last_message_at: string;
  created_at: string;
}
