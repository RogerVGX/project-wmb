import { readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Data } from 'resedit';

const asset = name => new URL('../assets/' + name, import.meta.url);
const art = await loadImage(readFileSync(asset('wmb.jpeg')));

function bitmap(ctx, size) {
  // Windows ICO uses bottom-up BGRA, followed by a DWORD-aligned transparency mask.
  const rgba = ctx.getImageData(0,0,size,size).data;
  const maskStride = Math.ceil(size/32)*4;
  const mask = 40 + rgba.length;
  const buffer = Buffer.alloc(mask + maskStride * size);
  buffer.writeUInt32LE(40);
  buffer.writeUInt32LE(size,4);
  buffer.writeUInt32LE(size*2,8);
  buffer.writeUInt16LE(1,12);
  buffer.writeUInt16LE(32,14);
  buffer.writeUInt32LE(rgba.length,20);
  for (let y=0; y<size; y++) {
    for (let x=0; x<size; x++) {
      const src = ((size-1-y)*size+x)*4;
      const dst = 40+(y*size+x)*4;
      buffer[dst] = rgba[src+2];
      buffer[dst+1] = rgba[src+1];
      buffer[dst+2] = rgba[src];
      buffer[dst+3] = rgba[src+3];
      if (!rgba[src+3]) buffer[mask+y*maskStride+(x>>3)] |= 128 >> (x%8);
    }
  }
  return Data.IconItem.from(size,size,buffer);
}

// Draw at high resolution, then area-average premultiplied pixels. A single
// 2048 -> 16 resize can skip fine diagonal strokes altogether.
function render(size, splash = false) {
  const scale = 8;
  const side = size * scale;
  const ctx = createCanvas(side,side).getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const pad = splash ? 0 : Math.max(1,Math.round(size/24))*scale;
  const width = side-2*pad;
  if (!splash) {
    ctx.beginPath();
    ctx.roundRect(pad,pad,width,width,width*.23);
    ctx.clip();
  }
  const crop = splash ? 0 : Math.round(art.width*(size<=48 ? .065 : .035));
  ctx.drawImage(art,crop,crop,art.width-2*crop,art.height-2*crop,pad,pad,width,width);
  const source = ctx.getImageData(0,0,side,side).data;
  const canvas = createCanvas(size,size);
  const output = canvas.getContext('2d');
  const image = output.createImageData(size,size);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    let a=0, r=0, g=0, b=0;
    for(let dy=0;dy<scale;dy++) for(let dx=0;dx<scale;dx++) {
      const i=((y*scale+dy)*side+x*scale+dx)*4;
      const alpha=source[i+3];
      a+=alpha;
      r+=alpha*source[i];
      g+=alpha*source[i+1];
      b+=alpha*source[i+2];
    }
    if (!a) continue;
    const offset=(y*size+x)*4;
    // Flatten the JPEG's near-black background to the splash's charcoal.
    const flat=splash && r/a<35;
    image.data[offset]=flat ? 20 : r/a;
    image.data[offset+1]=flat ? 20 : g/a;
    image.data[offset+2]=flat ? 20 : b/a;
    image.data[offset+3]=a/(scale*scale);
  }
  output.putImageData(image,0,0);
  return canvas;
}

writeFileSync(asset('splash-logo.png'),render(226,true).toBuffer('image/png'));
const icon = new Data.IconFile();
for (const size of [16,20,24,32,40,48,64,96,128,256]) {
  const canvas = render(size);
  const png = size === 256 ? canvas.toBuffer('image/png') : null;
  if (png) writeFileSync(asset('wmb.png'),png);
  const data = png ? Data.RawIconItem.from(png,size,size,32) : bitmap(canvas.getContext('2d'),size);
  icon.icons.push({width:size,height:size,planes:1,bitCount:32,data});
}
writeFileSync(asset('wmb.ico'),Buffer.from(icon.generate()));
