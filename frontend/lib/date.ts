export function parseUTC(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function formatUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysUTC(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

// Match the calendar date in the account's timezone. Before the account has
// loaded, use the browser's own calendar date.
export function todayLocal(timezone?: string): string {
  const now = new Date();
  if (timezone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    return ['year', 'month', 'day'].map((part) => parts.find(({ type }) => type === part)?.value).join('-');
  }
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDisplayDate(dateStr: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(parseUTC(dateStr));
}

function formatDayMonth(dateStr: string): string {
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    parseUTC(dateStr),
  );
}

export function formatOriginDate(originDate: string, targetDate: string): string {
  const diffDays = Math.round((parseUTC(targetDate).getTime() - parseUTC(originDate).getTime()) / 86_400_000);
  if (diffDays === 1) return 'вчера';
  if (diffDays === 2) return 'позавчера';
  return `с ${formatDayMonth(originDate)}`;
}

export function formatRuDate(dateStr: string, time?: string | null): string {
  const [y, m, d] = dateStr.split('-');
  const base = `${d}.${m}.${y}`;
  return time ? `${base} ${time}` : base;
}
