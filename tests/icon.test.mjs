import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Data } from 'resedit';
import { createCanvas, loadImage } from '@napi-rs/canvas';

test('Windows icon has transparent 32-bit frames and the full-size WMB artwork', async () => {
  const {icons} = Data.IconFile.from(readFileSync('assets/wmb.ico'));
  const sizes = [16,20,24,32,40,48,64,96,128,256];
  assert.deepEqual(icons.map(i => i.width || 256),sizes);
  for (const {width,height,bitCount,data} of icons) {
    assert.equal(width,height);
    assert.equal(bitCount,32);
    const n = width || 256;
    let rgba;
    if (data.isIcon()) {
      const pixels = Buffer.from(data.pixels);
      rgba = pixels;
      assert.equal(pixels.length,width * height * 4);
      assert.equal(pixels[3],0);
      assert.equal(pixels[4 * (width * width / 2 + width / 2) + 3],255);
    } else {
      assert.equal(data.width,256);
      assert.ok(Buffer.from(data.bin).equals(readFileSync('assets/wmb.png')));
      const ctx = createCanvas(n,n).getContext('2d');
      ctx.drawImage(await loadImage('assets/wmb.png'),0,0);
      rgba = ctx.getImageData(0,0,n,n).data;
    }
    for (let i=0;i<n;i++) {
      for (const p of [i,n*i,n*i+n-1,n*(n-1)+i]) assert.equal(rgba[p*4+3],0,'safe margin '+n);
    }
    assert.ok(rgba.some((v,i)=>i%4===1 && v>180),'cream strokes '+n);
  }
});

test('splash uses an opaque native-size frame with seamless charcoal edges', async () => {
  const logo = await loadImage('assets/splash-logo.png');
  assert.equal(logo.width,226);
  assert.equal(logo.height,226);
  const ctx = createCanvas(226,226).getContext('2d');
  ctx.drawImage(logo,0,0);
  const pixels = ctx.getImageData(0,0,226,226).data;
  for (let i=0;i<226;i++) for (const p of [i,i*226,i*226+225,225*226+i]) {
    assert.deepEqual([...pixels.slice(4*p,4*p+4)],[20,20,20,255]);
  }
});
