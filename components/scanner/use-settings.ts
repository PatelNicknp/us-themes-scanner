"use client";

import { useEffect, useRef, useState } from "react";
import { parseSettings, SETTINGS_COOKIE } from "@/lib/settings";
import type { Settings } from "@/lib/types";

const STORAGE_KEY = "themes-scanner-settings";

function persist(next: Settings) {
  const json = JSON.stringify(next);
  localStorage.setItem(STORAGE_KEY, json);
  document.cookie = `${SETTINGS_COOKIE}=${encodeURIComponent(json)}; path=/; max-age=31536000; SameSite=Lax`;
}

export function useSettings(initial: Settings) {
  const [settings, setSettings] = useState(initial);
  const settingsRef = useRef(initial);
  settingsRef.current = settings;

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    const next = parseSettings(saved);
    settingsRef.current = next;
    setSettings(next);
  }, []);

  function update(next: Settings) {
    settingsRef.current = next;
    setSettings(next);
    persist(next);
  }

  function toggle(key: keyof Settings) {
    update({ ...settingsRef.current, [key]: !settingsRef.current[key] });
  }

  return { settings, update, toggle };
}
