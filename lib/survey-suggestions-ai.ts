export interface SuggestionThemeItem {
  title: string;
  category: string;
  targetGroup?: string;
  mentionCount: number;
  sharePct: number;
  summary: string;
  policyAdvice: string;
  typicalQuotes: string[];
}

export interface SuggestionAiAnalysis {
  fingerprint: string;
  generatedAt: string;
  modelName: string;
  rawCount: number;
  effectiveCount: number;
  filteredNoiseCount: number;
  overallSummary: string;
  themes: SuggestionThemeItem[];
}

const NOISE_EXACT_REGEX =
  /^(无|没有|暂无|没什么|没有什么|无建议|无意见|暂无建议|暂无意见|没意见|没建议|无所谓|不给建议和意见|没有建议|没有意见|暂时没有|暂时无|还好|挺好|很好|挺好的|非常好|非常满意|满意|一般|可以|不错|都挺好|都很好|加油|支持|挺好挺好|ok|none|no|null|n\/a|\d+|[\p{P}\p{S}\s]+)$/iu;

export function normalizeSuggestionText(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function isNoiseSuggestion(text: string): boolean {
  const cleaned = normalizeSuggestionText(text);
  if (!cleaned) return true;
  const stripped = cleaned
    .replace(/^[\s。，、,.!！?？~～\-_；;：:]+/, '')
    .replace(/[\s。，、,.!！?？~～\-_；;：:]+$/, '');
  if (!stripped || stripped.length < 2) return true;
  if (NOISE_EXACT_REGEX.test(stripped)) return true;
  // Single repeated character like "哈哈哈" / "1111" / "。。。"
  if (/^(.)\1+$/u.test(stripped)) return true;
  return false;
}

export function partitionSuggestions<T extends { text: string }>(items: T[]): {
  effective: T[];
  noise: T[];
} {
  const effective: T[] = [];
  const noise: T[] = [];
  for (const item of items) {
    if (isNoiseSuggestion(item.text)) {
      noise.push(item);
    } else {
      effective.push(item);
    }
  }
  return { effective, noise };
}
