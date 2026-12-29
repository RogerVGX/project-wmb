import React, { memo, useMemo, useEffect, useRef } from 'react';
import type { Paragraph, Selection, Slide } from '../shared/contracts.cjs';
import { splitParagraph } from '../shared/split.cjs';

type Actions = { select: (s: Selection) => void; send: (s: Selection) => void };
type Props = Actions & {
  paragraphs: Paragraph[]; selected: Selection; part: number; live: Slide | null;
  enabled: boolean; limit: number;
};

const Row = memo(function Row({ item, text, preview, onAir, select, send }:
  Actions & {item: Selection; text: string; preview: boolean; onAir: boolean}) {
  return <button className={'paragraph' + (preview ? ' selected' : '') + (onAir ? ' on-air' : '')}
    onClick={()=>select(item)} onDoubleClick={()=>send(item)}>
    <p>{text}</p>
    <span className="badges">
      {preview && <em className="preview-badge">PREVIEW</em>}
      {onAir && <em className="live-badge">LIVE</em>}
    </span>
  </button>;
});

// Keep layout and reconciliation local when navigating large sermons.
const blockSize = 16;
type Line = { item: Selection; text:string };
type BlockProps = Actions & { rows: Line[]; preview: Selection | null; live: Slide | null };
const Block = memo(function Block({rows, preview, live, select, send}: BlockProps) {
  return <div className={preview ? 'reading-block current' : 'reading-block'}>
    {rows.map(row => <Row key={row.item.position+':'+row.item.part} {...row} select={select} send={send}
      preview={preview?.position===row.item.position && preview.part===row.item.part}
      onAir={live?.position===row.item.position && (live.part ?? 0)===row.item.part && live.text===row.text} />)}
  </div>;
});

export const ReadingList = memo(function ReadingList({paragraphs, selected, part, live, enabled, limit, select, send}: Props) {
  const { sermonId, language } = selected;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame=0;
    const observer = new ResizeObserver(() => {
      const row = list.current?.querySelector('.selected');
      row?.scrollIntoView({block:'nearest'});
      // Adjacent content-visibility blocks can reflow after the first scroll.
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const bounds = list.current?.getBoundingClientRect();
        const target = row?.getBoundingClientRect();
        if (bounds && target && (target.top>=bounds.bottom || target.bottom<=bounds.top))
          row?.scrollIntoView({block:'center'});
      });
    });
    observer.observe(list.current!);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  const blocks = useMemo(() => {
    const groups: Line[][] = [];
    for (const p of paragraphs) {
      const chunks = splitParagraph(p.text, enabled, limit);
      if (p.position % blockSize === 0) groups.push([]);
      chunks.forEach((text, part) => groups[groups.length-1].push({
        item: { sermonId, language, position:p.position, part },
        text
      }));
    }
    return groups;
  }, [paragraphs, sermonId, language, enabled, limit]);
  const emitting = live?.sermonId===sermonId && live.language===language ? live : null;
  return <div ref={list} className="paragraph-list">{blocks.map((rows,i) =>
    <Block key={i} rows={rows} select={select} send={send}
      preview={Math.floor(selected.position / blockSize) === i ? {...selected,part} : null}
      live={emitting && Math.floor(emitting.position / blockSize) === i ? emitting : null} />
  )}</div>;
});
