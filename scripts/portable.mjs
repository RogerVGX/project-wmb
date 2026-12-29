// Build the single-file launcher with the same pinned NSIS tools as electron-builder.
// Its stock portable template removes splashImage before Electron can paint, with
// no way to transfer elapsed time, so we supply a small project-specific template.
import { getMakeNsisPath, getNsisPluginsPath } from 'app-builder-lib/out/toolsets/windows.js';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { join, resolve } from 'node:path';

const { version } = JSON.parse(readFileSync('package.json','utf8'));
// Match the first CSS frame (236 DIP square with a 226 DIP icon). Windows' static
// bitmap control takes an uncompressed BGR bitmap with rows padded to 4 bytes.
const size=236;
const context=createCanvas(size,size).getContext('2d');
context.fillStyle='#141414';
context.fillRect(0,0,size,size);
context.drawImage(await loadImage('assets/splash-logo.png'),5,5);
const pixels=context.getImageData(0,0,size,size).data;
const bmp=Buffer.alloc(54+size*size*3);
bmp.write('BM');
bmp.writeUInt32LE(bmp.length,2);
bmp.writeUInt32LE(54,10);
bmp.writeUInt32LE(40,14);
bmp.writeInt32LE(size,18);
bmp.writeInt32LE(size,22);
bmp.writeUInt16LE(1,26);
bmp.writeUInt16LE(24,28);
bmp.writeUInt32LE(bmp.length-54,34);
for (let y=0;y<size;y++) {
  for (let x=0;x<size;x++) {
    const source = ((size-1-y)*size+x)*4;
    const dest = 54+(y*size+x)*3;
    for (let c=0;c<3;c++) bmp[dest+c]=pixels[source+2-c];
  }
}
writeFileSync('build-seed/first-frame.bmp',bmp);

const nsis=await getMakeNsisPath();
const plugins=join(await getNsisPluginsPath(),'x86-unicode');
const {status,error}=spawnSync(nsis.path,[
  '/V2', '/DVERSION='+version, '/DROOT='+resolve('.'), '/DPLUGINS='+plugins, 'scripts/portable.nsi'
],{stdio:'inherit',env:{...process.env,...nsis.env}});
if (error) throw error;
if (status!==0) throw Error('No se pudo generar el portable de Windows.');
console.log('Portable creado · Project-WMB-'+version+'-x64-portable.exe');
