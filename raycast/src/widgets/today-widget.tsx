import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { sortGtdItems } from "../../../frontend/lib/gtd";
import { api, loadDay, SignInRequired, today, type DayView } from "../api";
import { completeTask } from "../complete-task";
import { useLoad, useOperation } from "../ui";

async function load() {
  return loadDay(await today());
}

function open(name: string) {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

export default function TodayWidget() {
  const { value: day, loading, error, reload } = useLoad(load);
  const { busy, run } = useOperation();
  const signedOut = error instanceof SignInRequired;
  const tasks = sortGtdItems(day?.today.filter(item => item.status !== "done" && item.status !== "archived") ?? []);

  function update(work: (date: string) => Promise<unknown>) {
    if (!day) return;
    return run(async () => {
      try {
        await work(day.date);
      } finally {
        reload();
      }
    });
  }

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={loading || busy}
      actions={
        <ActionPanel>
          <Action
            title={signedOut ? "Войти в PerfTracker" : "Открыть задачи на сегодня"}
            icon={signedOut ? Icon.Person : Icon.List}
            onAction={() => open("tasks")}
          />
          {day && <Action title="Добавить задачу" icon={Icon.Plus} onAction={() => open("add-task")} />}
          {day && (
            <Action
              title="Подтянуть из Session"
              icon={Icon.Clock}
              onAction={() => update(date => api<DayView>("/days/" + date + "/pomodoros/sync-session", "POST"))}
            />
          )}
          {day && <Action title="Отметить день" icon={Icon.Calendar} onAction={() => open("edit-day")} />}
          <Action title="Обновить карточку" icon={Icon.ArrowClockwise} onAction={reload} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={signedOut ? "Войди в PerfTracker" : "PerfTracker Сегодня"}
        subtitle={signedOut ? "Нажми Enter, чтобы открыть форму входа" : error?.message}
      />
      {day && (
        <Widget.List.Item
          title={`Помидорки · ${day.pomodoros}`}
          subtitle={`Задачи · ${tasks.length}`}
          icon={Icon.Clock}
        />
      )}
      {tasks.slice(0, 11).map(task => (
        <Widget.List.Item
          key={task.id}
          id={String(task.id)}
          title={task.title}
          icon={Icon.Circle}
          actions={
            <ActionPanel>
              <Action
                title="Отметить выполненной"
                icon={Icon.CheckCircle}
                onAction={() => update(date => completeTask(task.id, date))}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
