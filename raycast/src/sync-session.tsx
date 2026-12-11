import { Detail } from "@raycast/api";
import { useCallback } from "react";
import { api, type DayView } from "./api";
import { LoadView, WithDate } from "./ui";

function Sync({ date }: { date: string }) {
  const sync = useCallback(() => api<DayView>("/days/" + date + "/pomodoros/sync-session", "POST"), [date]);
  return <LoadView load={sync}>{day => <Detail markdown={`## Помидорки за сегодня · ${day.pomodoros}\n\nКалендарь Session синхронизирован за ${day.date}.`} />}</LoadView>;
}
export default function Command() { return <WithDate>{date => <Sync date={date} />}</WithDate>; }
