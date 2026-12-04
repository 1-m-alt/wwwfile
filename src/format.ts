import type { Entry } from "./api";

export function formatSize(e: Entry): string {
  if (e.dir) return e.items === null ? "—" : `${e.items} ${e.items === 1 ? "item" : "items"}`;
  if (e.size < 1024) return `${e.size} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = e.size / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)} ${units[u]}`;
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function formatDate(ms: number): string {
  if (!ms) return "—";
  const d = new Date(ms);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return `Today, ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}`;
  if (sameDay(d, yesterday)) return "Yesterday";
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "2-digit" };
  if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("en-US", opts);
}
