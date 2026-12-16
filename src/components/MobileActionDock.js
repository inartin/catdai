export const mobileDockActionClass = "inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-on-accent transition-colors";

export function MobileActionDockSpacer({ className = "" }) {
  return <div aria-hidden="true" className={`h-[calc(6rem+env(safe-area-inset-bottom))] lg:hidden ${className}`} />;
}

export default function MobileActionDock({ label, onKeyDown, floating = false, children }) {
  return (
    <section aria-label={label} onKeyDown={onKeyDown}
      className={`fixed z-40 border bg-surface shadow-(--theme-shadow-feature-drawer) lg:hidden ${floating
        ? "inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] mx-auto max-w-sm rounded-2xl border-emerald-700/55 px-3 pb-3 pt-5"
        : "inset-x-0 bottom-0 rounded-t-2xl border-primary px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-4 ring-1 ring-primary/10"}`}>
      {children}
    </section>
  );
}
