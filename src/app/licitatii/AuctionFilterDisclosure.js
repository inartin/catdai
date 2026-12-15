'use client';

import { useId, useState } from 'react';

export default function AuctionFilterDisclosure({ heading, label, children }) {
  const [open, setOpen] = useState(false);
  const filtersId = useId();

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        {heading}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={filtersId}
          onClick={() => setOpen(!open)}
          className="group inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border border-control-border bg-surface px-4 text-sm font-semibold text-heading hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
            <path d="M4 5h16l-6 7v5l-4 2v-7L4 5Z" />
          </svg>
          {label}
          <span aria-hidden="true" className="size-2 -translate-y-0.5 rotate-45 border-r-2 border-b-2 motion-safe:transition-transform group-aria-expanded:translate-y-0.5 group-aria-expanded:rotate-[225deg]" />
        </button>
      </div>
      <div id={filtersId} className={`grid motion-safe:transition-[grid-template-rows,visibility] motion-safe:duration-200 motion-safe:ease-in-out ${open ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'}`}>
        <div className="min-h-0 overflow-clip [overflow-clip-margin:4px]">
          <div className="pt-3">{children}</div>
        </div>
      </div>
    </>
  );
}
