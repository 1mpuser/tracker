'use client';

import { useCallback, useEffect, useState } from 'react';
import type { DayView, GtdItem, HistoryEntry, Settings } from '@/types/api';
import {
  getDay,
  getHistory,
  getMe,
  getSettings,
  planForToday,
  setCategoryDone,
  syncSessionPomodoros,
  updateDay,
  updateDistraction,
  updateGtdItem,
  updatePomodoros,
  updateSettings,
} from '@/lib/api';
import { formatDisplayDate, todayLocal } from '@/lib/date';
import { isEveningWindow, isMorningWindow, isWeeklyReviewWindow } from '@/lib/notifications';
import { computeStreak } from '@/lib/streak';
import { computePomodoroStreak, POMODORO_MIN, POMODORO_OPT } from '@/lib/pomodoro';
import { useWeeklySummary } from '@/lib/useWeeklySummary';
import Header from './Header';
import SpheresPanel from './SpheresPanel';
import TodayPanel from './TodayPanel';
import DistractionPanel from './DistractionPanel';
import PomodoroPanel from './PomodoroPanel';
import StatsPanel from './StatsPanel';
import SettingsModal from './SettingsModal';
import DayDetailModal from './DayDetailModal';
import GtdScreen from './GtdScreen';
import RoutinesScreen from './RoutinesScreen';
import WeekBackfillScreen from './WeekBackfillScreen';
import styles from './Dashboard.module.css';

const HISTORY_LIMIT = 84;

const TABS = [
  { key: 'home', label: 'Главный' },
  { key: 'gtd', label: 'GTD' },
  { key: 'routines', label: 'Рутины' },
  { key: 'backfill', label: 'Пропуски недели' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

export default function Dashboard() {
  const [date, setDate] = useState(() => todayLocal());
  const [timezone, setTimezone] = useState<string | null>(null);
  const [day, setDay] = useState<DayView | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [email, setEmail] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [closingDay, setClosingDay] = useState(false);
  const [syncingSession, setSyncingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const { sendIfSunday, chartNode } = useWeeklySummary();

  const refreshAccount = useCallback(async () => {
    const { user } = await getMe();
    setDate(todayLocal(user.timezone));
    setTimezone(user.timezone);
    setEmail(user.email);
    setIsAdmin(user.isAdmin);
  }, []);

  useEffect(() => {
    refreshAccount().catch((e) => {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    });
  }, [refreshAccount]);

  const loadCore = useCallback(async () => {
    const [d, h, s] = await Promise.all([getDay(date), getHistory(HISTORY_LIMIT, date), getSettings()]);
    setDay(d);
    setHistory(h);
    setSettings(s);
  }, [date]);

  useEffect(() => {
    if (!timezone) return;
    setLoading(true);
    setError(null);
    loadCore()
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [loadCore, timezone]);

  useEffect(() => {
    // Ошибка синка Session привязана к дате, на которой она произошла —
    // при переключении даты она не должна висеть под чужим счётчиком.
    setSessionError(null);
  }, [date]);

  useEffect(() => {
    function checkDateRollover() {
      const current = todayLocal(timezone ?? undefined);
      if (current !== date) setDate(current);
    }
    const interval = setInterval(checkDateRollover, 60 * 1000);
    document.addEventListener('visibilitychange', checkDateRollover);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', checkDateRollover);
    };
  }, [date, timezone]);

  useEffect(() => {
    if (!settings?.notificationsEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    const check = () => {
      const now = new Date();
      if (isMorningWindow(now) && day && day.today.length === 0) {
        new Notification('Ещё не занёс задачи на сегодня');
      }
      if (isEveningWindow(now) && day && !day.eveningClosed) {
        new Notification('Отметь сферы за сегодня и закрой день');
      }
      if (isEveningWindow(now) && day && day.pomodoros < POMODORO_MIN) {
        new Notification(`Помидорки за день: ${day.pomodoros}/${POMODORO_MIN} — добей минимум`);
      }
      if (isWeeklyReviewWindow(now)) {
        const key = date;
        if (localStorage.getItem('weeklyReviewNotified') !== key) {
          new Notification(
            'Воскресенье — время для Weekly Review: разбери Корзину, пройдись по Бэклогу недели и Проектам',
          );
          localStorage.setItem('weeklyReviewNotified', key);
        }
      }
    };

    check();
    const interval = setInterval(check, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, [settings?.notificationsEnabled, day, date]);

  async function refreshDay() {
    setDay(await getDay(date));
  }

  async function refreshHistory() {
    setHistory(await getHistory(HISTORY_LIMIT, date));
  }

  async function enableNotifications() {
    if (typeof Notification === 'undefined') return;
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      setSettings(await updateSettings({ notificationsEnabled: true }));
    }
  }

  async function toggleCategory(key: string) {
    if (!day) return;
    const current = day.categories.find((c) => c.key === key);
    if (!current) return;
    setDay(await setCategoryDone(date, key, !current.done));
    refreshHistory();
  }

  async function toggleEveningClosed() {
    if (!day || closingDay) return;
    setClosingDay(true);
    try {
      const wasClosing = !day.eveningClosed;
      setDay(await updateDay(date, { eveningClosed: !day.eveningClosed }));
      // Сводка идёт фоном: интерфейс уже показал закрытый день.
      if (wasClosing) void sendIfSunday(date);
    } finally {
      setClosingDay(false);
    }
  }

  async function changeRating(rating: number) {
    setDay(await updateDay(date, { rating }));
    refreshHistory();
  }

  async function changeComment(comment: string) {
    setDay(await updateDay(date, { comment }));
  }

  async function addToday(title: string) {
    await planForToday(title, date);
    await refreshDay();
  }

  async function takeFromBacklog(ids: number[]) {
    await Promise.all(ids.map((id) => updateGtdItem(id, { plannedDate: date })));
    await refreshDay();
  }

  async function toggleTodayDone(item: GtdItem) {
    if (item.status === 'done') {
      await updateGtdItem(item.id, { status: 'backlog' });
    } else {
      await updateGtdItem(item.id, { status: 'done', plannedDate: date });
    }
    await refreshDay();
  }

  async function removeFromToday(id: number) {
    await updateGtdItem(id, { plannedDate: null });
    await refreshDay();
  }

  async function addDistractionMinutes(delta: number) {
    setDay(await updateDistraction(date, { delta }));
    refreshHistory();
  }

  async function resetDistraction() {
    setDay(await updateDistraction(date, { reset: true }));
    refreshHistory();
  }

  async function addPomodoro(delta: number) {
    setDay(await updatePomodoros(date, { delta }));
    refreshHistory();
  }

  async function resetPomodoro() {
    setDay(await updatePomodoros(date, { reset: true }));
    refreshHistory();
  }

  async function syncSession() {
    setSyncingSession(true);
    setSessionError(null);
    try {
      setDay(await syncSessionPomodoros(date));
      refreshHistory();
    } catch {
      setSessionError('Не удалось прочитать календарь Session');
    } finally {
      setSyncingSession(false);
    }
  }

  async function changeDistractionBudget(value: number) {
    setSettings(await updateSettings({ distractionBudget: value }));
  }

  if (loading) {
    return <div className={styles.loading}>загрузка…</div>;
  }

  if (error || !day || !settings) {
    return <div className={styles.loading}>Не удалось загрузить данные{error ? `: ${error}` : ''}</div>;
  }

  const todayCompleted = day.categories.filter((c) => c.done).length;
  const streak = computeStreak(history, { date, completed: todayCompleted });
  const pomodoroStreakMin = computePomodoroStreak(history, { date, pomodoros: day.pomodoros }, POMODORO_MIN);
  const pomodoroStreakOpt = computePomodoroStreak(history, { date, pomodoros: day.pomodoros }, POMODORO_OPT);
  const notificationsActive =
    settings.notificationsEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted';

  return (
    <div className={styles.wrap}>
      <div className={styles.topbar}>
        <nav className={styles.tabBar}>
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={activeTab === t.key}
              className={`${styles.tab} ${activeTab === t.key ? styles.tabActive : ''}`}
              onClick={() => setActiveTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <span className={styles.sysHint}>sys / daily-tracker</span>
      </div>

      {activeTab === 'home' && (
        <>
          <Header
            dateLabel={formatDisplayDate(date)}
            streak={streak}
            pomodoroStreakMin={pomodoroStreakMin}
            pomodoroStreakOpt={pomodoroStreakOpt}
            notificationsEnabled={notificationsActive}
            email={email}
            isAdmin={isAdmin}
            onEnableNotifications={enableNotifications}
            onOpenSettings={() => setSettingsOpen(true)}
          />
          <div className={styles.grid}>
            <SpheresPanel
              categories={day.categories}
              eveningClosed={day.eveningClosed}
              rating={day.rating}
              comment={day.comment}
              onToggle={toggleCategory}
              onToggleEveningClosed={toggleEveningClosed}
              onRatingChange={changeRating}
              onCommentChange={changeComment}
            />
            <TodayPanel
              items={day.today}
              onAdd={addToday}
              onTakeFromBacklog={takeFromBacklog}
              onToggleDone={toggleTodayDone}
              onRemove={removeFromToday}
            />
            <DistractionPanel
              minutes={day.distractionMinutes}
              budget={settings.distractionBudget}
              label={settings.distractionLabel}
              onAdd={addDistractionMinutes}
              onReset={resetDistraction}
              onBudgetChange={changeDistractionBudget}
            />
            <PomodoroPanel
              count={day.pomodoros}
              onAdd={addPomodoro}
              onReset={resetPomodoro}
              onSyncSession={settings.sessionSyncEnabled ? syncSession : undefined}
              syncing={syncingSession}
              syncError={sessionError}
            />
          </div>
          <StatsPanel history={history} onSelectDate={setSelectedDate} distractionLabel={settings.distractionLabel} />
        </>
      )}

      {activeTab === 'gtd' && <GtdScreen />}
      {activeTab === 'routines' && <RoutinesScreen />}
      {activeTab === 'backfill' && (
        <WeekBackfillScreen
          key={date}
          onDataChanged={() => { void refreshHistory().catch(console.error); }}
        />
      )}
      {settingsOpen && (
        <SettingsModal
          onClose={() => {
            setSettingsOpen(false);
            void refreshAccount().catch(console.error);
          }}
          onCategoriesChanged={refreshDay}
          onSettingsChanged={setSettings}
        />
      )}
      {selectedDate && (
        <DayDetailModal
          date={selectedDate}
          distractionLabel={settings.distractionLabel}
          onClose={() => setSelectedDate(null)}
        />
      )}
      {chartNode}
    </div>
  );
}
