import { AchievementEvent } from "../Interfaces/Achievement";

export function trollReference(userId: string, label: string = userId): string {
  return `\uFFF0${encodeURIComponent(userId)}:${encodeURIComponent(label)}\uFFF1`;
}

export function achievementDetail(text: string): Pick<AchievementEvent, "detail" | "detailParts"> {
  const parts: NonNullable<AchievementEvent["detailParts"]> = [];
  let detail = "";
  let last = 0;
  const pattern = /\uFFF0([^:\uFFF1]+):([^\uFFF1]*)\uFFF1/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const preceding = text.slice(last, match.index);
    parts.push(preceding, { userId: decodeURIComponent(match[1]) });
    detail += preceding + decodeURIComponent(match[2]);
    last = pattern.lastIndex;
  }
  if (!parts.length) return { detail: text };
  const remaining = text.slice(last);
  parts.push(remaining);
  return { detail: detail + remaining, detailParts: parts };
}
