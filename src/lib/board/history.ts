import type { BoardData } from "./types";

export const HISTORY_LIMIT = 50;

export interface HistoryState {
  past: BoardData[];
  present: BoardData;
  future: BoardData[];
}

export function historyInit(present: BoardData): HistoryState {
  return { past: [], present, future: [] };
}

export function historyCommit(history: HistoryState, next: BoardData): HistoryState {
  if (JSON.stringify(history.present) === JSON.stringify(next)) return history;
  return {
    past: [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
  };
}

export function historyUndo(history: HistoryState): HistoryState {
  if (history.past.length === 0) return history;
  const present = history.past[history.past.length - 1]!;
  return {
    past: history.past.slice(0, -1),
    present,
    future: [history.present, ...history.future].slice(0, HISTORY_LIMIT),
  };
}

export function historyRedo(history: HistoryState): HistoryState {
  if (history.future.length === 0) return history;
  const [present, ...future] = history.future;
  return {
    past: [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: present!,
    future,
  };
}
