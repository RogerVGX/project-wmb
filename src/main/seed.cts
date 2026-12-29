import { randomUUID } from 'node:crypto';
import { constants, copyFileSync, existsSync, linkSync, mkdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

export function ensureLibrary(userData: string, resources: string): string {
  const target = join(userData, 'wmb.sqlite');
  if (existsSync(target)) return target;

  mkdirSync(userData, {recursive:true});
  const source = join(resources, 'seed', 'wmb.sqlite');
  const staging = join(userData, 'wmb-' + randomUUID() + '.tmp');
  // Copy first. A hard link publishes the complete file without ever replacing
  // a library created by a second instance between the check and publication.
  copyFileSync(source, staging, constants.COPYFILE_EXCL);
  try {
    try {
      linkSync(staging, target);
    } catch (error) {
      // Some managed Windows profiles and filesystems disallow hard links.
      // COPYFILE_EXCL also refuses to replace a concurrently created database.
      const code = (error as NodeJS.ErrnoException).code ?? '';
      if (!['EPERM','EACCES','ENOTSUP','ENOSYS','EINVAL'].includes(code)) throw error;
      copyFileSync(staging, target, constants.COPYFILE_EXCL);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  } finally {
    unlinkSync(staging);
  }
  return target;
}
