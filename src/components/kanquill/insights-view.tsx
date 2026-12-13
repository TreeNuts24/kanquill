import { breakdownBy, completionPercent, insightsFor } from "@/lib/board/filters";
import { useKanquill } from "./store";

export function InsightsBody({ compact = false }: { compact?: boolean }) {
  const api = useKanquill();
  const stats = insightsFor(api.visible, api.today);
  const tiles = [
    ["Total", stats.total],
    ["Open", stats.open],
    ["In Progress", stats.inProgress],
    ["In Review", stats.inReview],
    ["Done", stats.done],
    ["Urgent", stats.urgent],
    ["Overdue", stats.overdue],
    ["Blocked", stats.blocked],
  ] as const;

  return (
    <div>
      {stats.total === 0 && (
        <p data-testid="insights-empty" className="text-sm text-muted">
          No tasks to summarize yet. Create a task or reset the demo data. Completion is 0%.
        </p>
      )}
      <ul
        className={
          compact
            ? "grid grid-cols-2 gap-2 sm:grid-cols-3"
            : "grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
        }
      >
        {tiles.map(([label, value]) => (
          <li key={label} className="rounded-md border border-border bg-surface p-3">
            <p className="text-sm text-muted">{label}</p>
            <p className="font-display text-2xl">{value}</p>
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <p className="text-sm font-semibold">
          Completion <span data-testid="insights-completion">{stats.completion}%</span>
        </p>
        <div
          className="mt-1 h-2 rounded-full bg-surface-2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={stats.completion}
          aria-label="Completion"
        >
          <div
            className="h-2 rounded-full bg-primary"
            style={{ width: `${completionPercent(stats.done, stats.total)}%` }}
          />
        </div>
      </div>
      {!compact && (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Breakdown title="By status" rows={breakdownBy(api.visible, "status")} />
          <Breakdown title="By priority" rows={breakdownBy(api.visible, "priority")} />
          <Breakdown title="By assignee" rows={breakdownBy(api.visible, "assignee")} />
        </div>
      )}
    </div>
  );
}

function Breakdown({
  title,
  rows,
}: {
  title: string;
  rows: { id: string; label: string; count: number; share: number }[];
}) {
  return (
    <section className="rounded-md border border-border bg-surface p-3">
      <h3 className="font-display text-lg">{title}</h3>
      <table className="mt-2 w-full text-sm">
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr>
            <th className="py-1 text-left">Name</th>
            <th className="py-1 text-right">Count</th>
            <th className="py-1 text-right">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-border">
              <td className="py-1">{row.label}</td>
              <td className="py-1 text-right">{row.count}</td>
              <td className="py-1 text-right">{row.share}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex flex-col gap-1" aria-hidden="true">
        {rows.map((row) => (
          <div key={row.id} className="flex items-center gap-2">
            <span className="w-24 truncate text-xs">{row.label}</span>
            <span className="h-2 flex-1 rounded-full bg-surface-2">
              <span
                className="block h-2 rounded-full bg-primary"
                style={{ width: `${row.share}%` }}
              />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function InsightsView() {
  const api = useKanquill();
  return (
    <div data-testid="panel-insights" className="px-3 py-3">
      <h2 className="font-display text-2xl">Insights</h2>
      <p className="mb-3 text-sm text-muted">{api.resultLabel}</p>
      {api.tasks.length === 0 && (
        <div data-testid="empty-board" className="mb-3">
          <button type="button" className="btn-primary" onClick={() => api.openCreate()}>
            Create task
          </button>
        </div>
      )}
      <InsightsBody />
    </div>
  );
}

export function InsightsStrip() {
  const api = useKanquill();
  if (api.prefs.view !== "board") return null;
  const stats = insightsFor(api.visible, api.today);
  return (
    <p data-testid="board-summary" className="px-3 py-1 text-sm text-muted">
      <span className="font-semibold text-fg">{stats.open} open</span>
      {" · "}
      {stats.overdue} overdue · {stats.blocked} blocked · {stats.completion}% done
    </p>
  );
}
