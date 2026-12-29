import type { Selection, Settings } from './contracts.cjs';
import { splitParagraph } from './split.cjs';

export function adjacent(
  current: Selection, delta: -1 | 1, settings: Pick<Settings, 'splitEnabled' | 'splitLimit'>,
  textAt: (position: number) => string | undefined
): Selection | null {
  const { sermonId, language, position } = current;
  const count = (text: string) => splitParagraph(text, settings.splitEnabled, settings.splitLimit).length;
  const text = textAt(position);
  if (text === undefined) return null;
  const parts = count(text);
  const part = Math.min(current.part ?? 0, parts - 1) + delta;
  if (part >= 0 && part < parts) return { sermonId, language, position, part };

  const next = textAt(position + delta);
  if (next === undefined) return null;
  return { sermonId, language, position: position + delta, part: delta === 1 ? 0 : count(next) - 1 };
}

export function sameSelection(a: Selection | null, b: Selection | null) {
  return !!a && !!b && a.sermonId === b.sermonId && a.language === b.language &&
    a.position === b.position && (a.part ?? 0) === (b.part ?? 0);
}
