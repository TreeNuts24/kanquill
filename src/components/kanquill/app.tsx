import { BoardView } from "./board-view";
import {
  BulkBar,
  DisplayPanel,
  FilterChips,
  FilterPanel,
  Footer,
  Header,
  LiveAnnouncer,
  Notice,
} from "./chrome";
import { CalendarView } from "./calendar-view";
import { InsightsStrip, InsightsView } from "./insights-view";
import { ListView } from "./list-view";
import {
  CommandPalette,
  ConfirmDialog,
  CreateDialog,
  ImportDialog,
  ShortcutsDialog,
  Toasts,
} from "./overlays";
import { KanquillProvider, useKanquill } from "./store";
import { TaskDrawer } from "./task-drawer";

export function KanquillApp() {
  return (
    <KanquillProvider>
      <Shell />
    </KanquillProvider>
  );
}

function Shell() {
  const api = useKanquill();
  return (
    <div data-testid="app-ready" className="min-h-screen bg-bg text-fg">
      <Header />
      <main id="main">
        <Notice />
        <FilterChips />
        <InsightsStrip />
        {api.prefs.view === "list" && <ListView />}
        {api.prefs.view === "calendar" && <CalendarView />}
        {api.prefs.view === "insights" && <InsightsView />}
        {api.prefs.view === "board" && <BoardView />}
        <BulkBar />
      </main>
      <Footer />
      <TaskDrawer />
      <CreateDialog />
      <CommandPalette />
      <ShortcutsDialog />
      <FilterPanel />
      <DisplayPanel />
      <ImportDialog />
      <ConfirmDialog />
      <Toasts />
      <LiveAnnouncer />
    </div>
  );
}
