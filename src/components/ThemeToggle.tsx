"use client";

import { useEffect, useSyncExternalStore } from "react";
import { SegmentedControl } from "glisse";
import { THEME_STORAGE_KEY, type ThemePreference } from "@/lib/theme";
import { Icon } from "./ui/Icon";

const OPTIONS: { value: ThemePreference; label: string; icon: "sun" | "moon" | "monitor" }[] = [
  { value: "light", label: "روشن", icon: "sun" },
  { value: "dark", label: "تیره", icon: "moon" },
  { value: "system", label: "مطابق سیستم", icon: "monitor" },
];

const listeners = new Set<() => void>();

function readPreference(): ThemePreference {
  const value = document.documentElement.getAttribute("data-theme-pref");
  return value === "light" || value === "dark" ? value : "system";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function resolve(preference: ThemePreference) {
  if (preference !== "system") return preference;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function apply(preference: ThemePreference) {
  const root = document.documentElement;
  const theme = resolve(preference);
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-theme-pref", preference);
  root.style.colorScheme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // storage unavailable: the choice lasts for this page only
  }
  listeners.forEach((listener) => listener());
}

/** Light / dark / system switch. The inline head script already applied the stored choice. */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  // The server cannot know the preference; React re-renders with the DOM value after hydration.
  const preference = useSyncExternalStore(subscribe, readPreference, () => "system" as ThemePreference);

  // While "system" is selected, follow the operating system live.
  useEffect(() => {
    if (preference !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [preference]);

  return (
    <SegmentedControl
      aria-label="پوسته"
      size={compact ? "sm" : "md"}
      value={preference}
      onValueChange={(next) => {
        if (next === "light" || next === "dark" || next === "system") {
          apply(next);
        }
      }}
      items={OPTIONS.map((option) => ({
        value: option.value,
        label: (
          <span className="inline-flex items-center gap-1.5" title={option.label}>
            <Icon name={option.icon} size={15} />
            <span className={compact ? "sr-only" : "hidden lg:inline"}>{option.label}</span>
          </span>
        ),
      }))}
    />
  );
}
