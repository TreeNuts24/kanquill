import type { Task } from "./types";

export function hasDependencyCycle(tasks: Pick<Task, "id" | "blockedBy">[]): boolean {
  const blockers = new Map(tasks.map((task) => [task.id, task.blockedBy]));
  const color = new Map<string, 0 | 1 | 2>();

  function visit(id: string): boolean {
    const state = color.get(id) ?? 0;
    if (state === 1) return true;
    if (state === 2) return false;
    color.set(id, 1);
    for (const next of blockers.get(id) ?? []) {
      if (!blockers.has(next)) continue;
      if (visit(next)) return true;
    }
    color.set(id, 2);
    return false;
  }

  for (const task of tasks) {
    if (visit(task.id)) return true;
  }
  return false;
}

export function dependencyError(
  tasks: Pick<Task, "id" | "blockedBy">[],
  taskId: string,
  nextBlockedBy: string[],
): string | null {
  if (nextBlockedBy.includes(taskId)) return "A task cannot block itself.";
  const known = new Set(tasks.map((task) => task.id));
  for (const blockerId of nextBlockedBy) {
    if (!known.has(blockerId)) return `Task ${blockerId} does not exist.`;
  }
  const unique = [...new Set(nextBlockedBy)];
  const hypothetical = tasks.map((task) =>
    task.id === taskId ? { ...task, blockedBy: unique } : task,
  );
  if (hasDependencyCycle(hypothetical)) {
    return "That link would create a dependency cycle.";
  }
  return null;
}

export function isBlocked(
  task: Pick<Task, "blockedBy">,
  tasks: Pick<Task, "id" | "status">[],
): boolean {
  const byId = new Map(tasks.map((item) => [item.id, item]));
  return task.blockedBy.some((id) => {
    const blocker = byId.get(id);
    return !!blocker && blocker.status !== "done";
  });
}

export function blockerTasks(task: Pick<Task, "blockedBy">, tasks: Task[]): Task[] {
  const wanted = new Set(task.blockedBy);
  return tasks.filter((item) => wanted.has(item.id));
}

export function tasksBlockedBy(taskId: string, tasks: Task[]): Task[] {
  return tasks.filter((item) => item.blockedBy.includes(taskId));
}
