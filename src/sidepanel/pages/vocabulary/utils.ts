import type { VocabularyEntry } from "@shared/types";
import { groupByLocalDay } from "../group-by-day";
import { sideUi } from "../ui";

// 复习短文生成的流式状态（由主组件持有，传给列表视图与生成卡片）
export type ComposeState = {
  day: string | null;
  text: string;
  streaming: boolean;
  provider?: string;
  words: string[];
  error?: string;
};

// 根据下次复习时间返回徽章颜色样式
export function dueColor(item: VocabularyEntry): string {
  if (item.pendingReview || !item.review) return `${sideUi.badgeBase} bg-amber-500/15 text-amber-700`;
  const diff = item.nextReviewAt - Date.now();
  if (diff <= 0) return `${sideUi.badgeBase} bg-amber-500/15 text-amber-300`;
  if (diff < 24 * 60 * 60 * 1000) return `${sideUi.badgeBase} bg-emerald-500/10 text-emerald-300`;
  return `${sideUi.badgeBase} bg-slate-800 text-slate-400`;
}

// 根据下次复习时间返回文案（待复习 / 今日内 / 明天 / N 天后）
export function dueLabel(item: VocabularyEntry): string {
  if (item.pendingReview) return "待同步排期";
  if (!item.review) return "等待 Folio 排期";
  const diff = item.nextReviewAt - Date.now();
  if (diff <= 0) return "待复习";
  const days = Math.round(diff / (24 * 60 * 60 * 1000));
  if (days < 1) return "今日内";
  if (days === 1) return "明天";
  return `${days} 天后`;
}

// 按添加日期分组（新→旧），同组内同样按添加时间倒序
export function groupByDay(items: VocabularyEntry[]): Array<{ day: string; entries: VocabularyEntry[] }> {
  const newestFirst = [...items].sort((a, b) => b.addedAt - a.addedAt);
  return groupByLocalDay(newestFirst, (entry) => entry.addedAt, true);
}
