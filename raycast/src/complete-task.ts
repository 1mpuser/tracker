import { api } from "./api";

export async function completeTask(id: number, plannedDate?: string) {
  await api("/gtd/items/" + id, "PATCH", { status: "done", plannedDate });
}
