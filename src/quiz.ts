import type { Region } from './regions.ts';

export type Progress = Record<string, { correct: number; wrong: number }>;

export function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function makeRound(pool: Region[], count: number, stats?: Progress): Region[] {
  const candidates = shuffled(pool);
  if (!stats || count >= pool.length) return candidates.slice(0, count);
  const mistakes = (r: Region) => Math.max(0, (stats[r.id]?.wrong ?? 0) - (stats[r.id]?.correct ?? 0));
  return shuffled(candidates.sort((a, b) => mistakes(b) - mistakes(a)).slice(0, count));
}

export function normalize(value: string): string {
  return value.toLowerCase().replaceAll('ё', 'е').trim().replace(/^г\.\s*/u, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

export function matches(value: string, variants: string[]): boolean {
  const answer = normalize(value);
  return Boolean(answer) && variants.some(variant => normalize(variant) === answer);
}

export function variants(region: Region, answer: 'name' | 'capital'): string[] {
  if (answer === 'capital') return [region.capital, ...region.capitalAliases];
  const short = region.name.replace(/^Республика /u, '').replace(/ (область|край)$/u, '');
  return [region.name, short, region.name.replace(/ область$/u, ' обл.'), ...region.regionAliases];
}

export function recordAnswer(previous: Progress, id: string, correct: boolean): Progress {
  const old = previous[id] ?? { correct: 0, wrong: 0 };
  return { ...previous, [id]: { correct: old.correct + Number(correct), wrong: old.wrong + Number(!correct) } };
}

export function choices(target: Region, answer: 'name' | 'capital', pool: Region[]): string[] {
  const values = new Set([target[answer]]);
  const accepted = variants(target, answer);
  for (const region of pool) {
    if (values.size === 4) break;
    const candidate = region[answer];
    if (!matches(candidate, accepted)) values.add(candidate);
  }
  return shuffled([...values]);
}

export function loadProgress(): Progress {
  try {
    const stored = JSON.parse(localStorage.getItem('georussia-progress-v1') ?? '{}');
    if (!stored || typeof stored !== 'object') return {};
    return Object.fromEntries(Object.entries(stored as Progress).filter(([, value]) =>
      value && Number.isSafeInteger(value.correct) && value.correct >= 0 &&
      Number.isSafeInteger(value.wrong) && value.wrong >= 0));
  } catch {
    return {};
  }
}
