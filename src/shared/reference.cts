// Also embedded in the standalone HTML sources. Keep this formatter self-contained.
export function sermonReference(title: string, code: string) {
  return [title.trim(), code.trim()].filter(Boolean).join(' • ');
}
