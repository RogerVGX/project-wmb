import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';

export function checkWindowsIcon(path, requireX64 = false) {
  const pe = NtExecutable.from(readFileSync(path));
  if (requireX64) assert.equal(pe.newHeader.fileHeader.machine, 0x8664, 'Expected x64 application');
  const {entries} = NtExecutableResource.from(pe);
  const [group] = Resource.IconGroupEntry.fromEntries(entries);
  assert.ok(group, 'Missing Windows icon group');
  const expected = Data.IconFile.from(readFileSync('assets/wmb.ico'));
  for (const {width, data} of expected.icons) {
    const item = group.icons.find(icon => icon.width === width);
    const found = entries.find(e => e.type === 3 && e.lang === group.lang && e.id === item?.iconID);
    const pixels = Buffer.from(data.isIcon() ? data.generate() : data.bin);
    assert.ok(found && pixels.equals(Buffer.from(found.bin)), 'Wrong WMB icon at '+(width || 256)+' px');
  }
  console.log('Windows icon OK', expected.icons.length, 'sizes in', path);
}

if (import.meta.main) {
  const [, , installer, app, uninstaller] = process.argv;
  checkWindowsIcon(installer);
  checkWindowsIcon(app, true);
  checkWindowsIcon(uninstaller);
}
