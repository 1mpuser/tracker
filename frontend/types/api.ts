export interface CategoryView {
  key: string;
  label: string;
  done: boolean;
}

export interface DayView {
  date: string;
  distractionMinutes: number;
  pomodoros: number;
  eveningClosed: boolean;
  rating: number | null;
  comment: string | null;
  categories: CategoryView[];
  today: GtdItem[];
}

export interface BrowserReminder {
  kind: 'plan' | 'close-day' | 'pomodoros' | 'weekly-review';
  pomodoros: number;
}

export interface BackfillDay {
  date: string;
  pomodoros: number;
  eveningClosed: boolean;
  reportSent: boolean;
  categories: Pick<CategoryView, 'key' | 'label' | 'done'>[];
}

export interface BackfillWeek {
  start: string;
  end: string;
  days: BackfillDay[];
  telegramConfigured: boolean;
}

export interface DayDeliveryReport {
  sent: number;
  failed: number;
  skipped: number;
}

export interface HistoryEntry {
  date: string;
  completed: number;
  total: number;
  pomodoros: number;
  distractionOver: boolean;
  rating: number | null;
}

export interface Category {
  id: number;
  key: string;
  label: string;
  order: number;
  archived: boolean;
}

export interface TaskTemplate {
  id: number;
  text: string;
  order: number;
}

export interface Settings {
  id: number;
  distractionBudget: number;
  distractionLabel: string;
  notificationsEnabled: boolean;
  icloudEnabled: boolean;
  sessionSyncEnabled: boolean;
}

export interface CategoryStat {
  key: string;
  label: string;
  doneCount: number;
  totalDays: number;
  pct: number;
}

export interface DistractionWeekStat {
  weekStart: string;
  avgMinutes: number;
  budget: number;
}

export interface DistractionDayStat {
  date: string;
  minutes: number;
  budget: number;
  pct: number;
}

export interface WeekDayStat {
  date: string;
  weekday: string;
  pomodoros: number;
  rating: number | null;
  closed: boolean;
}

export interface WeekStats {
  weekStart: string;
  weekEnd: string;
  days: WeekDayStat[];
  totalPomodoros: number;
  avgPomodoros: number;
  bestDay: { date: string; weekday: string; pomodoros: number } | null;
  avgRating: number | null;
  ratedDays: number;
  categories: { label: string; doneCount: number }[];
  distractionAvgMinutes: number;
  distractionBudget: number;
  distractionLabel: string;
}

export type GtdStatus =
  | 'inbox' | 'backlog' | 'calendar' | 'someday' | 'waiting' | 'project' | 'reference' | 'done' | 'archived';

export interface GtdItem {
  id: number;
  title: string;
  notes: string | null;
  status: GtdStatus;
  parentId: number | null;
  scheduledDate: string | null;
  scheduledTime: string | null;
  waitingFor: string | null;
  acceptanceCriteria: string | null;
  discussWith: string | null;
  plannedDate: string | null;
  dueDate: string | null;
  priority: boolean;
  order: number;
  completedAt: string | null;
  decidedAt: string | null;
  deferCount: number;
}

/**
 * Сырая запись рутины — ровно то, что отдают POST /routines и PATCH /routines/:id.
 * Прогресса за неделю (`done`, `days`) здесь нет: он считается только в
 * `RoutineView`, который приходит из GET /routines и с эндпоинтов отметок.
 */
export interface Routine {
  id: number;
  title: string;
  timesPerDay: number;
  daysPerWeek: number;
  categoryId: number | null;
  archived: boolean;
  order: number;
  createdAt: string;
}

export interface RoutineView {
  id: number;
  title: string;
  timesPerDay: number;
  daysPerWeek: number;
  categoryId: number | null;
  done: number;
  days: { date: string; count: number }[];
  order: number;
}

export interface RoutinesWeek {
  weekStart: string;
  weekEnd: string;
  routines: RoutineView[];
}

export interface RoutineHistoryWeek {
  weekStart: string;
  items: { routineId: number; done: number; daysPerWeek: number }[];
}

export interface TelegramBotView {
  configured: boolean;
  source: 'db' | null;
  username: string | null;
  tokenHint: string | null;
}

export interface TelegramChat {
  id: number;
  title: string;
  chatId: string;
  daily: boolean;
  weekly: boolean;
  createdAt: string;
}

export interface TelegramChatList {
  chats: TelegramChat[];
}

export interface TelegramChatInfo {
  chatId: string;
  title: string;
  type: string;
}

export interface ICloudView {
  configured: boolean;
  appleId: string | null;
  remindersList: string;
}

export interface SessionView {
  configured: boolean;
  calendarName: string | null;
  minMinutes: number;
  icloudConfigured: boolean;
}
