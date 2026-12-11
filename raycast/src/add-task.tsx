import { Action, ActionPanel, Icon, List, showHUD } from "@raycast/api";
import { useState } from "react";
import { api, today } from "./api";
import { useOperation, WithDate } from "./ui";

function Capture() {
  const [text, setText] = useState("");
  const { busy, run } = useOperation();
  const title = text.trim();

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
      isLoading={busy}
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
    </List>
  );
}

export default function Command() { return <WithDate>{() => <Capture />}</WithDate>; }
