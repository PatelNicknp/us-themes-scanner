"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PageNav } from "./chrome";
import { SWITCHES } from "@/lib/settings";
import type { Settings } from "@/lib/types";
import { useSettings } from "./use-settings";

export function SettingsScreen({ initialSettings }: { initialSettings: Settings }) {
  const { settings, toggle } = useSettings(initialSettings);
  const router = useRouter();
  const [busy, setBusy] = useState<"morning" | "open-check" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function run(kind: "morning" | "open-check") {
    setBusy(kind);
    setFailed(false);
    setMessage(kind === "morning" ? "Running the morning scan. This usually takes under a minute." : "Checking the open…");
    try {
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      const body = (await response.json()) as { ok?: boolean; summary?: string };
      setFailed(!response.ok || body.ok === false);
      setMessage(body.summary || (response.ok ? "Done." : "That run didn't finish."));
      if (response.ok && body.ok !== false) router.refresh();
    } catch {
      setFailed(true);
      setMessage("The scan couldn't be reached. Check that this computer is online, then try again.");
    } finally {
      setBusy(null);
    }
  }

  let lastGroup = "";

  return (
    <main className="page desk">
      <header className="top">
        <div className="title-block">
          <div className="title-row">
            <h1>
              <Link href="/">Themes Scanner</Link>
            </h1>
          </div>
          <p className="lede">Turn pieces of the scanner on or off.</p>
        </div>
      </header>
      <PageNav current="themes" />
      <Link href="/" className="back">
        <span aria-hidden="true">‹</span> Today&apos;s themes
      </Link>
      <p className="quiet">
        Each switch changes the page right away. The morning job still saves every scan, so turning something
        back on brings it back.
      </p>
      {SWITCHES.map((item) => {
        const showGroup = item.group !== lastGroup;
        lastGroup = item.group;
        const on = settings[item.key];
        return (
          <div key={item.key}>
            {showGroup ? <h2 className="settings-group">{item.group}</h2> : null}
            <div className="card switch-row">
              <div>
                <div className="switch-title">{item.title}</div>
                <p className="quiet">{item.body}</p>
              </div>
              <Switch
                checked={on}
                onCheckedChange={() => toggle(item.key)}
                aria-label={item.title}
              />
            </div>
          </div>
        );
      })}

      <h2 className="settings-group">Run it now</h2>
      <section className="card run-card">
        <p className="quiet">
          The weekday job runs about 5:30 AM Pacific, then checks the open around 6:45 AM. On the public
          site, that job is what updates the numbers. These buttons update the copy on this computer.
        </p>
        <div className="run-actions">
          <Button disabled={busy !== null} onClick={() => run("morning")}>
            {busy === "morning" ? "Running…" : "Run the morning scan now"}
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => run("open-check")}>
            {busy === "open-check" ? "Checking…" : "Run the after-open check now"}
          </Button>
        </div>
        {message ? <p className={failed ? "note warn" : "note"}>{message}</p> : null}
        {!failed && message && busy === null ? (
          <p>
            <Link href="/">See today&apos;s themes</Link>
          </p>
        ) : null}
      </section>
    </main>
  );
}
