import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import Modal from './Modal';

export default function ImportantDateEditor({ title, value, onClose, onSave }: {
  title: string;
  value: string;
  onClose: () => void;
  onSave: (date: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (draft === value) { onClose(); return; }
    setSaving(true);
    setError('');
    try {
      await onSave(draft);
      onClose();
    } catch {
      setError('Could not save the date. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <Modal open title={title} onClose={() => { if (!saving) onClose(); }} overlayClassName="safe-area-modal-overlay">
      <div className="space-y-4">
        <label className="block text-sm text-text-secondary">
          Date
          <input type="date" className="input important-date-input mt-1" value={draft} disabled={saving} onChange={event => setDraft(event.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {draft && <button type="button" className="btn btn-ghost mr-auto" disabled={saving} onClick={() => setDraft('')}>Clear</button>}
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}><Check size={16} /> {saving ? 'Saving…' : 'Save date'}</button>
        </div>
      </div>
    </Modal>,
    document.body,
  );
}
