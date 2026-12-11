import { Action, ActionPanel, Icon, List, showHUD } from "@raycast/api";
import { useState } from "react";
import { BUCKET_TABS, findSimilar } from "../../frontend/lib/gtd";
import { api, today, type GtdItem } from "./api";
import { useLoad, useOperation, WithDate } from "./ui";

function loadActiveTasks() {
  return api<GtdItem[]>("/gtd/items");
}

function Capture() {
  const [text, setText] = useState("");
  const { busy, run } = useOperation();
  const { value: activeTasks, loading } = useLoad(loadActiveTasks);
  const title = text.trim();
  const similar = activeTasks ? findSimilar(title, activeTasks) : [];

  function save(destination: "inbox" | "today") {
    return run(async () => {
      if (!title) return;
      if (destination === "inbox") {
        await api("/gtd/items", "POST", { title });
        await showHUD("Добавлено в Корзину");
      } else {
        await api("/gtd/items/today", "POST", { title, date: await today() });
        await showHUD("Добавлено на сегодня");
      }
    });
  }

  return (
    <List
      filtering={false}
      isLoading={busy || loading}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Название задачи"
    >
      {title ? (
        <List.Item
          id="capture"
          title={title}
          icon={Icon.Plus}
          accessories={[{ text: "↵ В Корзину   ⌘↵ На сегодня" }]}
          actions={
            <ActionPanel>
              <Action title="В Корзину" icon={Icon.Tray} onAction={() => save("inbox")} />
              <Action title="Добавить на сегодня" icon={Icon.Calendar} onAction={() => save("today")} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView title="Введи название задачи" />
      )}
      {similar.length > 0 && (
        <List.Section title="Похоже, уже есть">
          {similar.map(task => (
            <List.Item
              key={task.id}
              id={`similar-${task.id}`}
              title={task.title}
              subtitle={BUCKET_TABS.find(tab => tab.status === task.status)?.label}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

export default function Command() { return <WithDate>{() => <Capture />}</WithDate>; }
