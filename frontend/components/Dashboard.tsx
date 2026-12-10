'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayView, GtdItem, HistoryEntry, Settings } from '@/types/api';
import {
  claimBrowserReminders,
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
import { browserReminderTitle } from '@/lib/notifications';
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
const REFRESH_INTERVAL = 20_000;
const REMINDER_INTERVAL = 60_000;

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
  const coreRevision = useRef(0);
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

  useEffect(() => {
    if (!timezone) return;
    setLoading(true);
    setError(null);
    let active = true;
    let refreshing = false;
    let loaded = false;

    async function refresh() {
      const current = todayLocal(timezone ?? undefined);
      if (current !== date) {
        setDate(current);
        return;
      }
      if (refreshing) return;
      refreshing = true;
      const revision = coreRevision.current;
      try {
        const [day, history, settings] = await Promise.all([getDay(date), getHistory(HISTORY_LIMIT, date), getSettings()]);
        if (!active || revision !== coreRevision.current) return;
        setDay(day);
        setHistory(history);
        setSettings(settings);
        setError(null);
        setLoading(false);
        loaded = true;
      } catch (e) {
        if (active && !loaded) {
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        }
      } finally {
        refreshing = false;
      }
    }

    function onVisible() {
      if (document.visibilityState === 'visible') void refresh();
    }

    void refresh();
    const interval = setInterval(refresh, REFRESH_INTERVAL);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refresh);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refresh);
    };
  }, [date, timezone]);

  useEffect(() => {
    // Ошибка синка Session привязана к дате, на которой она произошла —
    // при переключении даты она не должна висеть под чужим счётчиком.
    setSessionError(null);
  }, [date]);

  useEffect(() => {
    if (!settings?.notificationsEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    let active = true;
    let checking = false;

    async function check() {
      if (checking || Notification.permission !== 'granted') return;
      checking = true;
      try {
        const reminders = await claimBrowserReminders();
        if (!active || Notification.permission !== 'granted') return;
        for (const reminder of reminders) {
          new Notification(browserReminderTitle(reminder), { tag: `tracker-${reminder.kind}` });
        }
      } catch {
        // Keep reminders silent when the server cannot confirm that they're due.
      } finally {
        checking = false;
      }
    }

    void check();
    const interval = setInterval(check, REMINDER_INTERVAL);
    window.addEventListener('online', check);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('online', check);
    };
  }, [settings?.notificationsEnabled]);

  function applyDay(updated: DayView) {
    coreRevision.current++;
    setDay((previous) => previous?.date === updated.date ? updated : previous);
  }

  function applySettings(updated: Settings) {
    coreRevision.current++;
    setSettings(updated);
  }

  async function refreshDay() {
    applyDay(await getDay(date));
  }

  async function refreshHistory() {
    const updated = await getHistory(HISTORY_LIMIT, date);
    coreRevision.current++;
    setHistory(updated);
  }

  async function enableNotifications() {
    if (typeof Notification === 'undefined') return;
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      applySettings(await updateSettings({ notificationsEnabled: true }));
    }
  }

  async function toggleCategory(key: string) {
    if (!day) return;
    const current = day.categories.find((c) => c.key === key);
    if (!current) return;
    applyDay(await setCategoryDone(date, key, !current.done));
    refreshHistory();
  }

  async function toggleEveningClosed() {
    if (!day || closingDay) return;
    setClosingDay(true);
    try {
      const wasClosing = !day.eveningClosed;
      applyDay(await updateDay(date, { eveningClosed: !day.eveningClosed }));
      // Сводка идёт фоном: интерфейс уже показал закрытый день.
      if (wasClosing) void sendIfSunday(date);
    } finally {
      setClosingDay(false);
    }
  }

  async function changeRating(rating: number) {
    applyDay(await updateDay(date, { rating }));
    refreshHistory();
  }

  async function changeComment(comment: string) {
    applyDay(await updateDay(date, { comment }));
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
    applyDay(await updateDistraction(date, { delta }));
    refreshHistory();
  }

  async function resetDistraction() {
    applyDay(await updateDistraction(date, { reset: true }));
    refreshHistory();
  }

  async function addPomodoro(delta: number) {
    applyDay(await updatePomodoros(date, { delta }));
    refreshHistory();
  }

  async function resetPomodoro() {
    applyDay(await updatePomodoros(date, { reset: true }));
    refreshHistory();
  }

  async function syncSession() {
    setSyncingSession(true);
    setSessionError(null);
    try {
      applyDay(await syncSessionPomodoros(date));
      refreshHistory();
    } catch {
      setSessionError('Не удалось прочитать календарь Session');
    } finally {
      setSyncingSession(false);
    }
  }

  async function changeDistractionBudget(value: number) {
    applySettings(await updateSettings({ distractionBudget: value }));
  }

  if (loading || (day && day.date !== date && !error)) {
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
          onSettingsChanged={applySettings}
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
