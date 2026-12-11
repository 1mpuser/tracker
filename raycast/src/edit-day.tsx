import { Action, ActionPanel, Form, showHUD } from "@raycast/api";
import { useRef } from "react";
import { api, loadDay, type DayView } from "./api";
import { LoadView, useDatedLoad, useOperation, WithDate } from "./ui";

type Values = { spheres: string[]; rating: string; comment: string };

function DayForm({ day }: { day: DayView }) {
  const { busy, run } = useOperation();
  const saved = useRef(new Map(day.categories.map(c => [c.key, c.done])));
  function save(values: Values, close: boolean) {
    return run(async () => {
      if (Buffer.byteLength(values.comment) > 200) throw new Error("Сократи комментарий до 200 байт");
      const path = "/days/" + day.date;
      for (const category of day.categories) {
        const done = values.spheres.includes(category.key);
        if (done !== saved.current.get(category.key)) {
          await api(path + "/categories/" + encodeURIComponent(category.key), "PATCH", { done });
          saved.current.set(category.key, done);
        }
      }
      await api(path, "PATCH", {
        ...(values.rating && Number(values.rating) !== day.rating && {rating: Number(values.rating)}),
        ...(values.comment !== (day.comment ?? "") && {comment: values.comment}),
        ...(close && {eveningClosed: true}),
      });
      if (close && new Date(day.date + "T12:00:00Z").getUTCDay() === 0) {
        const result = await api<{reason?: string}>(path + "/weekly-summary", "POST", {});
        if (result.reason === "send-failed") throw new Error("День закрыт. Недельная сводка не отправлена");
      }
      await showHUD(close ? "День закрыт" : "Отметки сохранены");
    });
  }
  return <Form navigationTitle={day.date} isLoading={busy} actions={<ActionPanel>
    <Action.SubmitForm title="Сохранить отметки" onSubmit={(v: Values) => save(v, false)} />
    {!day.eveningClosed && <Action.SubmitForm title="Сохранить и закрыть день" onSubmit={(v: Values) => save(v, true)} />}
  </ActionPanel>}>
    <Form.TagPicker id="spheres" title="Отмеченные сферы" defaultValue={day.categories.filter(c => c.done).map(c => c.key)}>
      {day.categories.map(c => <Form.TagPicker.Item key={c.key} value={c.key} title={c.label} />)}
    </Form.TagPicker>
    <Form.Dropdown id="rating" title="Оценка" defaultValue={String(day.rating ?? "")}>
      {day.rating === null && <Form.Dropdown.Item value="" title="Без оценки" />}
      {Array.from({ length: 10 }, (_, i) => <Form.Dropdown.Item key={i} value={String(i+1)} title={String(i+1)} />)}
    </Form.Dropdown>
    <Form.TextArea id="comment" title="Комментарий" defaultValue={day.comment ?? ""} />
    <Form.Description text={day.eveningClosed ? "День закрыт" : "При закрытии трекер отправит сводку в подключённые чаты."} />
  </Form>;
}

function EditDay({ date }: { date: string }) {
  return <LoadView load={useDatedLoad<DayView>(date, loadDay)}>{day => <DayForm day={day} />}</LoadView>;
}
export default function Command() { return <WithDate>{date => <EditDay date={date} />}</WithDate>; }
