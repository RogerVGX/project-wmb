export function splitParagraph(text: string, enabled: boolean, limit: number): string[] {
 if (!enabled || text.length <= limit) return [text];
 const chunks: string[] = [];
 let rest = text.trim();
 while (rest.length > limit) {
   const window = rest.slice(0, limit + 1);
   let cut = -1;
   for (const match of window.matchAll(/[.!?…](?:["'”’)]*)\s+/gu)) {
     const end = (match.index ?? 0) + match[0].trimEnd().length;
     if (end <= limit && end >= limit * 0.45) cut = end;
   }
   if (cut < 1) { const space = window.search(/\s+\S*$/u); if (space > 0) cut = space; }
   if (cut < 1) { const nextSpace = rest.search(/\s/u); cut = nextSpace > 0 ? nextSpace : rest.length; }
   chunks.push(rest.slice(0, cut).trim());
   rest = rest.slice(cut).trimStart();
 }
 if (rest) chunks.push(rest);
 return chunks.length ? chunks : [text];
}
