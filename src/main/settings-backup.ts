// One-time copy of settings.json before a migration rewrites it, so the file as written by v2.16.3 survives (an older build
// after a rollback would otherwise read the migrated file). Never overwrites an existing copy.
import * as fs from 'fs';
export const SETTINGS_BACKUP_SUFFIX = '.v2.16.bak';
/** Returns true if a copy was made. Throws on I/O errors: the caller logs and carries on. */
export function backupBeforeMigrate(file: string): boolean {
  const bak = file + SETTINGS_BACKUP_SUFFIX;
  if (!fs.existsSync(file) || fs.existsSync(bak)) return false;
  fs.copyFileSync(file, bak, fs.constants.COPYFILE_EXCL);
  return true;
}
