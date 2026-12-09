export const mobileDockActionClass = "inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-on-accent transition-colors";

export function MobileActionDockSpacer({ className = "" }) {
  return <div aria-hidden="true" className={`h-[calc(6rem+env(safe-area-inset-bottom))] lg:hidden ${className}`} />;
}

export default function MobileActionDock({ label, onKeyDown, children }) {
  return (
    <section aria-label={label} onKeyDown={onKeyDown}
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-2xl border border-primary bg-surface px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-4 shadow-(--theme-shadow-feature-drawer) ring-1 ring-primary/10 lg:hidden">
      {children}
    </section>
  );
}
