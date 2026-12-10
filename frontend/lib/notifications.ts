import type { BrowserReminder } from '@/types/api';
import { POMODORO_MIN } from './pomodoro';

export function browserReminderTitle(reminder: BrowserReminder): string {
  switch (reminder.kind) {
    case 'plan':
      return 'Ещё не занёс задачи на сегодня';
    case 'close-day':
      return 'Отметь сферы за сегодня и закрой день';
    case 'pomodoros':
      return `Помидорки за день: ${reminder.pomodoros}/${POMODORO_MIN} — добей минимум`;
    case 'weekly-review':
      return 'Воскресенье — время для Weekly Review: разбери Корзину, пройдись по Бэклогу недели и Проектам';
  }
}
