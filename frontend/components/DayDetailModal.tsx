'use client';

import { useEffect, useState } from 'react';
import styles from './DayDetailModal.module.css';
import type { DayView } from '@/types/api';
import { getDay } from '@/lib/api';
import { formatDisplayDate } from '@/lib/date';

interface DayDetailModalProps {
  date: string;
  distractionLabel: string;
  onClose: () => void;
}

export default function DayDetailModal({ date, distractionLabel, onClose }: DayDetailModalProps) {
  const [day, setDay] = useState<DayView | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setDay(null);
    setFailed(false);
    getDay(date).then((view) => {
      if (active) setDay(view);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [date]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label={formatDisplayDate(date)} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <span className={styles.dateLabel}>{formatDisplayDate(date)}</span>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </div>

        {failed && <div className={styles.loading} role="alert">Не удалось загрузить день.</div>}
        {!day && !failed && <div className={styles.loading}>загрузка…</div>}
        {day && (
          <div className={styles.body}>
            <div className={styles.section}>
              {day.categories.map((c) => (
                <div key={c.key} className={styles.viewRow}>
                  <span className={`${styles.viewMark} ${c.done ? styles.viewMarkDone : ''}`}>
                    {c.done ? '✓' : ''}
                  </span>
                  <span>{c.label}</span>
                </div>
              ))}
            </div>
            <div className={styles.section}>
              <div className={styles.viewLine}>{distractionLabel}: {day.distractionMinutes} мин</div>
              <div className={styles.viewLine}>Помидорок: {day.pomodoros}</div>
              <div className={styles.viewLine}>День закрыт: {day.eveningClosed ? 'да' : 'нет'}</div>
              <div className={styles.viewLine}>Оценка: {day.rating === null ? '—' : `${day.rating}/10`}</div>
              {day.comment && <div className={styles.viewLine}>Комментарий: {day.comment}</div>}
            </div>
            <div className={styles.section}>
              {day.today.length === 0 && <div className={styles.viewEmpty}>Задач не было</div>}
              {day.today.map((t) => (
                <div key={t.id} className={`${styles.viewTask} ${t.status === 'done' ? styles.viewTaskDone : ''}`}>
                  {t.title}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
