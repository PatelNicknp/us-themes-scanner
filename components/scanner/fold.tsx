"use client";

import { useState, type ReactNode } from "react";

export function Fold({
  title,
  summary,
  children,
  section,
}: {
  title: string;
  summary: string;
  children: ReactNode;
  section?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rc-card fold" data-risk-section={section}>
      <button type="button" className="fold-btn" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className="fold-copy">
          <h2>{title}</h2>
          <p className="fold-summary">{summary}</p>
        </span>
        <span className="fold-cue">{open ? "Close" : "Open"}</span>
      </button>
      {open ? <div className="fold-body">{children}</div> : null}
    </section>
  );
}

export function MoreRows({
  count,
  limit,
  children,
}: {
  count: number;
  limit: number;
  children: (shown: number) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const shown = open || count <= limit ? count : limit;
  return (
    <>
      {children(shown)}
      {count > limit ? (
        <button type="button" className="more-btn" onClick={() => setOpen((value) => !value)}>
          {open ? "Show less" : "Show more"}
        </button>
      ) : null}
    </>
  );
}
