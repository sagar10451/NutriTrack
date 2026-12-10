import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ImportantDateEditor from '../components/ImportantDateEditor';
import { formatDateKey } from '../utils/calculations';
import { getImportantDateNotifications } from '../utils/importantDates';

describe('Important dates', () => {
  it('keeps the calendar selection local until Save date is clicked', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const onSave = vi.fn(async () => {});
    const onClose = vi.fn();
    const editor = render(<ImportantDateEditor title="Service · Next on" value="" onClose={onClose} onSave={onSave} />);
    try {
      fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-10' } });
      expect(onSave).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onClose).toHaveBeenCalledOnce();
      expect(onSave).not.toHaveBeenCalled();
      editor.unmount();

      const reopened = render(<ImportantDateEditor title="Service · Next on" value="" onClose={onClose} onSave={onSave} />);
      try {
        expect(screen.getByLabelText('Date')).toHaveValue('');
        fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-10' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save date' }));
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
        expect(onSave).toHaveBeenCalledExactlyOnceWith('2026-12-10');
      } finally {
        reopened.unmount();
      }
    } finally {
      editor.unmount();
      scrollTo.mockRestore();
    }
  });

  it('queues future native notifications for all eight calendar dates at 11:15', () => {
    const entries = [{ item: 'Service', lastDone: '', nextOn: '2027-01-04' }];
    const scheduled = getImportantDateNotifications(entries, new Date(2026, 11, 10));
    expect(scheduled).toHaveLength(8);
    expect(formatDateKey(scheduled[0].date)).toBe('2026-12-28');
    expect(formatDateKey(scheduled[7].date)).toBe('2027-01-04');
    expect(scheduled.every(({ date }) => date.getHours() === 11 && date.getMinutes() === 15)).toBe(true);
    expect(getImportantDateNotifications(entries, new Date(2027, 0, 4, 11, 16))).toEqual([]);
  });
});
