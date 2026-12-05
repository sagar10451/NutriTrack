import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { checkICloudAvailability } from '../services/cloudStorage';
import { downloadJSON, exportAllData } from '../services/exportImport';

export default function DataBackupNotice() {
  const [showNotice, setShowNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Your data is only stored on this iPhone. Export a backup before deleting the app.');

  useEffect(() => {
    checkICloudAvailability()
      .then(status => setShowNotice(!status.available))
      .catch(() => setShowNotice(true));
  }, []);

  if (!showNotice) return null;

  const exportBackup = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await downloadJSON(await exportAllData());
      setMessage('Choose Save to Files, then select iCloud Drive. Export again after adding more data.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not export your backup.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="mb-4 rounded-xl border border-warning-yellow/40 bg-warning-yellow/10 px-4 py-3" role="alert">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-text-primary">{message}</p>
        <button type="button" className="btn btn-secondary shrink-0" onClick={exportBackup} disabled={busy}>
          <Download size={14} /> {busy ? 'Preparing…' : 'Export backup'}
        </button>
      </div>
    </aside>
  );
}
