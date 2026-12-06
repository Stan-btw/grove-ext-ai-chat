import type { ReactNode } from 'react';

export interface QuickSearchItem {
  id: string;
  label: string;
  subtitle?: string;
  group?: string;
  keywords?: string[];
  shortcut?: string;
  badge?: string | number;
  icon?: ReactNode;
  onSelect: () => void;
}

export interface ScoredQuickSearchItem {
  item: QuickSearchItem;
  score: number;
  indices: number[];
}

export interface GroupedQuickSearchResults {
  groupOrder: string[];
  grouped: Record<string, ScoredQuickSearchItem[]>;
  flatList: ScoredQuickSearchItem[];
}

export function fuzzyMatchLabel(
  text: string,
  query: string
): { matches: boolean; score: number; indices: number[] } {
  if (!query) return { matches: true, score: 0, indices: [] };
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();

  let qIdx = 0;
  const indices: number[] = [];
  for (let i = 0; i < lowerText.length; i += 1) {
    if (lowerText[i] === lowerQuery[qIdx]) {
      indices.push(i);
      qIdx += 1;
      if (qIdx === lowerQuery.length) {
        const spread = indices[indices.length - 1] - indices[0] + 1;
        const compactness = (lowerQuery.length / Math.max(spread, 1)) * 120;
        const startBonus = indices[0] === 0 ? 40 : 0;
        return { matches: true, score: compactness + startBonus, indices };
      }
    }
  }
  return { matches: false, score: 0, indices: [] };
}

export function scoreQuickSearchItem(
  item: QuickSearchItem,
  rawQuery: string
): ScoredQuickSearchItem | null {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return { item, score: 0, indices: [] };
  }

  const labelLower = item.label.toLowerCase();
  const subIdx = labelLower.indexOf(query);
  if (subIdx >= 0) {
    const indices: number[] = [];
    for (let i = 0; i < query.length; i += 1) {
      indices.push(subIdx + i);
    }
    const prefixBonus = subIdx === 0 ? 400 : 0;
    const exactBonus = labelLower === query ? 300 : 0;
    return {
      item,
      score: 1000 + prefixBonus + exactBonus - labelLower.length,
      indices,
    };
  }

  if (item.subtitle && item.subtitle.toLowerCase().includes(query)) {
    return { item, score: 620, indices: [] };
  }

  if (item.keywords?.some((kw) => kw.toLowerCase().includes(query))) {
    return { item, score: 560, indices: [] };
  }

  if (item.group && item.group.toLowerCase().includes(query)) {
    return { item, score: 420, indices: [] };
  }

  const fuzzy = fuzzyMatchLabel(item.label, query);
  if (fuzzy.matches) {
    return { item, score: fuzzy.score, indices: fuzzy.indices };
  }

  return null;
}

export function filterAndGroupQuickSearchItems(
  items: QuickSearchItem[],
  rawQuery: string,
  defaultGroup = 'Navigation'
): GroupedQuickSearchResults {
  const query = rawQuery.trim();
  const scored: ScoredQuickSearchItem[] = [];

  for (const item of items) {
    const res = scoreQuickSearchItem(item, query);
    if (res) scored.push(res);
  }

  if (query) {
    scored.sort((a, b) => b.score - a.score);
  }

  const grouped: Record<string, ScoredQuickSearchItem[]> = {};
  const groupOrder: string[] = [];

  for (const entry of scored) {
    const groupName = entry.item.group || defaultGroup;
    if (!grouped[groupName]) {
      grouped[groupName] = [];
      groupOrder.push(groupName);
    }
    grouped[groupName].push(entry);
  }

  const flatList: ScoredQuickSearchItem[] = [];
  for (const groupName of groupOrder) {
    for (const entry of grouped[groupName]) {
      flatList.push(entry);
    }
  }

  return { groupOrder, grouped, flatList };
}

export function isQuickSearchShortcut(e: {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): boolean {
  if (!(e.metaKey || e.ctrlKey)) return false;
  if (e.altKey || e.shiftKey) return false;
  if (e.code && e.code.toLowerCase() === 'keyk') return true;
  return e.key.toLowerCase() === 'k';
}
