import type { Subtask } from "./types";

export interface TaskTemplate {
  id: string;
  name: string;
  description: string;
  subtasks: string[];
}

export const TEMPLATES: TaskTemplate[] = [
  {
    id: "blank",
    name: "Blank task",
    description: "",
    subtasks: [],
  },
  {
    id: "bug",
    name: "Bug Report",
    description: [
      "## Summary",
      "",
      "## Steps to reproduce",
      "",
      "1. ",
      "",
      "## Expected",
      "",
      "## Actual",
      "",
      "## Environment",
      "",
    ].join("\n"),
    subtasks: ["Reproduce", "Find cause", "Fix", "Verify"],
  },
  {
    id: "feature",
    name: "Feature Spec",
    description: ["## Problem", "", "## Proposal", "", "## Acceptance criteria", ""].join("\n"),
    subtasks: ["Draft spec", "Implement", "Review", "Document"],
  },
  {
    id: "incident",
    name: "Ops Incident",
    description: ["## Impact", "", "## Timeline", "", "## Mitigation", "", "## Follow-up", ""].join(
      "\n",
    ),
    subtasks: ["Acknowledge", "Mitigate", "Confirm recovery", "Write follow-up"],
  },
  {
    id: "release",
    name: "Release Checklist",
    description: ["## Scope", "", "## Risks", "", "## Rollback", ""].join("\n"),
    subtasks: ["Freeze scope", "Run checks", "Deploy", "Verify", "Announce"],
  },
];

export function templateById(id: string): TaskTemplate | undefined {
  return TEMPLATES.find((template) => template.id === id);
}

export interface TemplateDraft {
  title: string;
  description: string;
  subtasks: Subtask[];
}

/** Prefill description and subtasks. Never overwrite a title the user already typed. */
export function applyTemplate<T extends TemplateDraft>(
  draft: T,
  template: TaskTemplate,
): Omit<T, "subtasks"> & { subtasks: Subtask[] } {
  return {
    ...draft,
    title: draft.title,
    description: template.description,
    subtasks: template.subtasks.map((title, index) => ({
      id: `tpl-${template.id}-${index + 1}`,
      title,
      done: false,
    })),
  };
}
