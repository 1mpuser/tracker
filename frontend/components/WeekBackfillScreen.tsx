'use client';

import { useEffect, useState } from 'react';
import { closeBackfillDay, getBackfillWeek, postBackfillReport } from '@/lib/api';
import { formatDisplayDate } from '@/lib/date';
import { formatWeekRangeShort } from '@/lib/weekly';
import type { BackfillDay, BackfillWeek } from '@/types/api';
import styles from './WeekBackfillScreen.module.css';

interface WeekBackfillScreenProps {
  onDataChanged: () => void;
}

export default function WeekBackfillScreen({ onDataChanged }: WeekBackfillScreenProps) {
  const [week, setWeek] = useState<BackfillWeek | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getBackfillWeek().then((data) => {
      if (!active) return;
      setWeek(data);
      setLoadError(false);
      setSelectedDate((current) => data.days.some((day) => day.date === current)
        ? current
        : (data.days.find((day) => !day.eveningClosed) ?? data.days[0])?.date ?? '');
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [reload]);

  function updateDay(date: string, patch: Partial<BackfillDay>) {
    setWeek((current) => current && {
      ...current,
      days: current.days.map((day) => day.date === date ? { ...day, ...patch } : day),
    });
  }

  const selected = week?.days.find((day) => day.date === selectedDate);

  return (
    <section className={styles.screen} aria-labelledby="backfill-heading">
      <header className={styles.header}>
        <h1 id="backfill-heading">Пропуски недели</h1>
        {week && <span>{formatWeekRangeShort(week.start, week.end)}</span>}
      </header>
      {loadError ? (
        <div className={styles.panel}>
          <p role="alert">Не удалось загрузить дни недели.</p>
          <button type="button" className={styles.action} onClick={() => {
            setLoadError(false);
            setReload((value) => value + 1);
          }}>Повторить</button>
        </div>
      ) : !week ? (
        <p role="status">Загружаем неделю…</p>
      ) : !selected ? (
        <p className={styles.panel}>Прошедших дней на этой неделе пока нет.</p>
      ) : (
        <div className={styles.layout}>
          <nav className={styles.days} aria-label="Прошедшие дни недели">
            {week.days.map((day) => (
              <button
                type="button"
                key={day.date}
                aria-pressed={day.date === selectedDate}
                disabled={busy}
                onClick={() => setSelectedDate(day.date)}
              >
                <span>{formatDisplayDate(day.date)}</span>
                <small>{day.reportSent ? 'Отчёт отправлен' : day.eveningClosed ? 'День закрыт' : 'Можно заполнить'}</small>
              </button>
            ))}
          </nav>
          <BackfillForm
            key={selected.date}
            day={selected}
            telegramConfigured={week.telegramConfigured}
            busy={busy}
            setBusy={setBusy}
            onSaved={(patch) => {
              updateDay(selected.date, patch);
              onDataChanged();
            }}
            onReload={() => setReload((value) => value + 1)}
          />
        </div>
      )}
    </section>
  );
}

interface BackfillFormProps {
  day: BackfillDay;
  telegramConfigured: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSaved: (patch: Partial<BackfillDay>) => void;
  onReload: () => void;
}

function BackfillForm({ day, telegramConfigured, busy, setBusy, onSaved, onReload }: BackfillFormProps) {
  const [count, setCount] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const canFillCount = !day.eveningClosed && day.pomodoros === 0;

  async function sendReport() {
    try {
      const report = await postBackfillReport(day.date);
      if (report.failed) {
        setFeedback({
          text: report.sent || report.skipped
            ? 'Отчёт дошёл не во все чаты. Можно повторить отправку.'
            : 'День закрыт. Отчёт не отправился, попробуйте ещё раз.',
          error: true,
        });
      } else if (report.sent || report.skipped) {
        onReload();
        setFeedback({
          text: report.sent ? 'Отчёт отправлен в Telegram.' : 'Отчёт уже отправлен или отправляется.',
          error: false,
        });
      } else {
        onReload();
        setFeedback({ text: 'День закрыт. Для отчёта настройте Telegram и чат для дневных сводок.', error: true });
      }
    } catch {
      setFeedback({ text: 'День закрыт. Не удалось подтвердить отправку отчёта.', error: true });
    }
  }

  async function submit() {
    setBusy(true);
    setFeedback(null);
    try {
      if (!day.eveningClosed) {
        const pomodoros = canFillCount && count !== '' ? Number(count) : undefined;
        try {
          await closeBackfillDay(day.date, { pomodoros, categories: selected });
        } catch {
          onReload();
          setFeedback({ text: 'Не удалось сохранить день. Проверьте данные и повторите.', error: true });
          return;
        }
        onSaved({
          eveningClosed: true,
          pomodoros: pomodoros ?? day.pomodoros,
          categories: day.categories.map((cat) => selected.includes(cat.key) ? { ...cat, done: true } : cat),
        });
      }
      if (telegramConfigured) await sendReport();
      else setFeedback({ text: 'День сохранён и закрыт.', error: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.panel} onSubmit={(event) => {
      event.preventDefault();
      if (!busy) void submit();
    }}>
      <h2>{formatDisplayDate(day.date)}</h2>
      <div className={styles.counter}>
        {canFillCount ? (
          <label>
            Помидорки
            <input
              type="number" min={0} max={2147483647} step={1} placeholder="0"
              value={count} disabled={busy} onChange={(event) => setCount(event.target.value)}
            />
          </label>
        ) : (
          <div>
            Помидорки <strong>{day.pomodoros}</strong>
            {!day.eveningClosed && <small>Уже записаны</small>}
          </div>
        )}
      </div>
      {day.categories.length > 0 && (
        <fieldset className={styles.categories} disabled={busy || day.eveningClosed}>
          <legend>Сферы</legend>
          {day.categories.map((cat) => (
            <label key={cat.key}>
              <input
                type="checkbox"
                checked={cat.done || (!day.eveningClosed && selected.includes(cat.key))}
                disabled={cat.done}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((keys) => checked ? [...keys, cat.key] : keys.filter((key) => key !== cat.key));
                }}
              />
              {cat.label}
            </label>
          ))}
        </fieldset>
      )}
      {!day.eveningClosed && <p className={styles.hint}>После закрытия день будет доступен для просмотра.</p>}
      {!telegramConfigured && !day.reportSent && <p className={styles.hint}>Для отправки настройте Telegram и чат для дневных сводок.</p>}
      {(!day.eveningClosed || (telegramConfigured && !day.reportSent)) && (
        <button type="submit" className={styles.action} disabled={busy}>
          {busy ? 'Подождите…' : day.eveningClosed ? 'Отправить отчёт' : telegramConfigured ? 'Закрыть и отправить отчёт' : 'Сохранить и закрыть'}
        </button>
      )}
      {feedback && <p className={feedback.error ? styles.error : styles.hint} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    </form>
  );
}
