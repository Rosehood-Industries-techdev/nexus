// Saving and sharing backup files, used by Settings and the dashboard's reminder.
import { store } from './store.js';
import { toast } from './ui.js';
import { todayKey } from './util.js';
import { isNative, saveBackupToDevice, shareBackup } from './native.js';

const backupName = () => `nexus-backup-${todayKey()}.json`;
const backupText = () => JSON.stringify(store.exportData(), null, 2);
const markDone = () => store.setBackup({ lastAt: new Date().toISOString(), snoozedUntil: null });

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves a file to Documents in the phone app, or downloads it in a browser. Says where it went; false if it failed. */
export async function saveFile(filename, text, label = 'File') {
  if (!isNative) {
    download(filename, text);
    toast(`${label} downloaded.`);
    return true;
  }
  try {
    toast(`${label} saved to ${await saveBackupToDevice(filename, text)}.`, { timeout: 6000 });
    return true;
  } catch (error) {
    toast(error.message || 'Could not save the file.', { timeout: 7000 });
    return false;
  }
}

export async function backUp() {
  if (await saveFile(backupName(), backupText(), 'Backup')) markDone();
}

export async function shareBackupFile() {
  try {
    if (await shareBackup(backupName(), backupText())) markDone();
  } catch (error) {
    toast(error.message || 'Could not share the backup.', { timeout: 7000 });
  }
}
