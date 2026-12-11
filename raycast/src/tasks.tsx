import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { useCallback, useState } from "react";
import { BUCKET_TABS, sortGtdItems } from "../../frontend/lib/gtd";
import { api, loadDay, type GtdItem, type GtdStatus } from "./api";
import { completeTask } from "./complete-task";
import { LoadView, useOperation, WithDate } from "./ui";

function Tasks({ date }: { date: string }) {
  const [bucket, setBucket] = useState<GtdStatus | "today">("today");
  const { busy, run } = useOperation();
  const load = useCallback(async () => sortGtdItems(bucket === "today"
    ? (await loadDay(date)).today
    : await api<GtdItem[]>("/gtd/items?status=" + bucket)), [date, bucket]);
  return <LoadView load={load}>{(items, reload) => {
    function update(work: () => Promise<unknown>, title: string) {
      return run(async () => {
        await work();
        reload();
        await showToast(Toast.Style.Success, title);
      });
    }
    return <List isLoading={busy} searchBarPlaceholder="Найти задачу" searchBarAccessory={
      <List.Dropdown tooltip="Список GTD" value={bucket} onChange={v => setBucket(v as typeof bucket)}>
        <List.Dropdown.Item title="Сегодня" value="today" />
        {BUCKET_TABS.map(tab => <List.Dropdown.Item key={tab.status} title={tab.label} value={tab.status} />)}
      </List.Dropdown>
    }>
      <List.EmptyView title="Задач нет" />
      {items.map(item => <List.Item key={item.id} title={item.title}
        icon={item.status === "done" ? Icon.CheckCircle : Icon.Circle}
        accessories={[{text: item.dueDate ?? undefined}, {text: item.plannedDate === date ? "Сегодня" : undefined}]}
        actions={<ActionPanel>
          {item.status === "backlog" && item.plannedDate !== date && <Action title="Взять на сегодня" onAction={() => update(() => api("/gtd/items/" + item.id, "PATCH", { plannedDate: date }), "Запланировано на сегодня")} />}
          {item.status !== "done" && item.status !== "archived" && <Action title="Отметить выполненной" onAction={() => update(() => completeTask(item.id, bucket === "today" ? date : undefined), "Задача выполнена")} />}
          <Action.CopyToClipboard title="Скопировать название" content={item.title} />
        </ActionPanel>} />)}
    </List>;
  }}</LoadView>;
}

export default function Command() { return <WithDate>{date => <Tasks date={date} />}</WithDate>; }
