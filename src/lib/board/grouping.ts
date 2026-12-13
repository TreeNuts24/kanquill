import {
  ASSIGNEES,
  NO_TAG,
  PRIORITIES,
  PRIORITY_LABEL,
  TAGS,
  UNASSIGNED,
  type Swimlane,
  type Task,
} from "./types";

export interface Lane {
  id: string;
  label: string;
  taskIds: string[];
}

export function laneIdFor(
  task: Pick<Task, "priority" | "assignee" | "tags">,
  mode: Swimlane,
): string {
  if (mode === "none") return "all";
  if (mode === "priority") return task.priority;
  if (mode === "assignee") return task.assignee ?? "unassigned";
  return task.tags[0] ?? "no-tag";
}

/**
 * Group tasks into swimlanes. A task with several tags is placed only in its
 * first tag's lane — never duplicated.
 */
export function groupTasks(tasks: Task[], mode: Swimlane): Lane[] {
  if (mode === "none") {
    return [{ id: "all", label: "All tasks", taskIds: tasks.map((task) => task.id) }];
  }

  if (mode === "priority") {
    return PRIORITIES.map((priority) => ({
      id: priority,
      label: PRIORITY_LABEL[priority],
      taskIds: tasks.filter((task) => task.priority === priority).map((task) => task.id),
    }));
  }

  if (mode === "assignee") {
    const lanes: Lane[] = ASSIGNEES.map((name) => ({
      id: name,
      label: name,
      taskIds: tasks.filter((task) => task.assignee === name).map((task) => task.id),
    }));
    lanes.push({
      id: "unassigned",
      label: UNASSIGNED,
      taskIds: tasks.filter((task) => task.assignee === null).map((task) => task.id),
    });
    return lanes;
  }

  const buckets = new Map<string, string[]>();
  for (const tag of TAGS) buckets.set(tag, []);
  buckets.set("no-tag", []);
  for (const task of tasks) {
    const key = task.tags[0] ?? "no-tag";
    const bucketKey = buckets.has(key) ? key : "no-tag";
    buckets.get(bucketKey)?.push(task.id);
  }
  const lanes: Lane[] = TAGS.map((tag) => ({
    id: tag,
    label: tag,
    taskIds: buckets.get(tag) ?? [],
  }));
  lanes.push({ id: "no-tag", label: NO_TAG, taskIds: buckets.get("no-tag") ?? [] });
  return lanes;
}
