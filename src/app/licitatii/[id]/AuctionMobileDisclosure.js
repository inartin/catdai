export default function AuctionMobileDisclosure({ expanded, onToggle, detailsId, label }) {
  return (
    <button type="button" aria-expanded={expanded} aria-controls={detailsId} onClick={onToggle}
      className={`flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 bg-surface px-4 py-3 text-sm font-semibold text-primary-dark hover:bg-primary-light/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary md:hidden ${expanded ? 'border-b border-divider' : ''}`}>
      <span>{label}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        aria-hidden="true" className={`size-5 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}>
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  );
}
