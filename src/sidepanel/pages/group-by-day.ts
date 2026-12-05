type DayGroup<T> = { day: string; entries: T[] };

export function groupByLocalDay<T>(
  items: T[],
  timestamp: (item: T) => number,
  relative = false
): DayGroup<T>[] {
  const today = new Date();
  const todayStart = today.setHours(0, 0, 0, 0);
  const yesterdayStart = today.setDate(today.getDate() - 1);
  const groups = new Map<string, DayGroup<T>>();
  let current: { start: number; end: number; group: DayGroup<T> } | undefined;
  for (const item of items) {
    const ts = timestamp(item);
    if (!current || !(ts >= current.start && ts < current.end)) {
      const date = new Date(ts);
      const label = date.toLocaleDateString();
      const start = date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() + 1);
      const end = date.setHours(0, 0, 0, 0);
      const prefix = !relative ? "" : start === todayStart ? "今天 · " : start === yesterdayStart ? "昨天 · " : "";
      const day = prefix + label;
      const group = groups.get(day) ?? { day, entries: [] };
      groups.set(day, group);
      current = { start, end, group };
    }
    current.group.entries.push(item);
  }
  return Array.from(groups.values());
}
