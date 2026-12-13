import { useEffect, useId, useRef, type ReactNode } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function DialogFrame({
  title,
  onClose,
  testId,
  children,
  labelledBy,
  focusSelector,
}: {
  title: string;
  onClose: () => void;
  testId: string;
  children: ReactNode;
  labelledBy?: string;
  focusSelector?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  const labelId = labelledBy ?? titleId;

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () =>
      [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (element) => !element.closest("[hidden]") && element.offsetParent !== null,
      );
    const picked = focusSelector ? root.querySelector<HTMLElement>(focusSelector) : null;
    (picked ?? focusables()[0])?.focus();

    function onKey(event: KeyboardEvent) {
      if (!root) return;
      const dialogs = [...document.querySelectorAll("[role='dialog']")];
      if (dialogs[dialogs.length - 1] !== root) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      previous?.focus();
    };
  }, [focusSelector]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-overlay p-2 sm:items-center">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        data-testid={testId}
        className="max-h-modal flex w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-lg"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 id={labelId} className="font-display text-xl">
            {title}
          </h2>
          <button type="button" className="btn-outline" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>
  );
}
