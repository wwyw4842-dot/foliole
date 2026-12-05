// The side panel is bilingual; each message keeps its two forms together.
const messages = {
  "sidepanel.tab.latest": ["当前结果", "Current"],
  "sidepanel.tab.history": ["最近记录", "Recent"],
  "sidepanel.tab.vocab": ["生词本", "Vocabulary"],
  "sidepanel.tab.overview": ["学习概览", "Overview"],
  "sidepanel.tab.practice": ["口语陪练", "Practice"],
  "sidepanel.tab.reviewArticles": ["复习文章", "Review Articles"],
  "sidepanel.tab.writing": ["写作批改", "Writing"],
  "sidepanel.tab.writingAnalysis": ["写作分析", "Writing analysis"],
  "sidepanel.tab.chat": ["AI 追问", "Ask AI"],
  "sidepanel.status.ready": ["可以使用", "Ready"],
  "sidepanel.status.loading": ["正在载入", "Loading"],
  "sidepanel.status.error": ["请重新载入", "Reload needed"],
  "sidepanel.more": ["更多", "More"],
  "sidepanel.more.label": ["更多学习工具", "More learning tools"],
  "sidepanel.tagline": ["把一次查词，变成下一次记住。", "Turn one lookup into something you remember."],
  "sidepanel.navigation": ["学习面板", "Learning panel"],
} as const;

const column = typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("zh") ? 0 : 1;

export function t(key: keyof typeof messages): string {
  return messages[key][column];
}
