import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebPushSettings from '../components/WebPushSettings';

const { enableWebPush, isDeviceSubscribed, prepareWebPush } = vi.hoisted(() => ({
  enableWebPush: vi.fn(),
  isDeviceSubscribed: vi.fn(),
  prepareWebPush: vi.fn(),
}));

vi.mock('../services/webPush', () => ({
  enableWebPush, isDeviceSubscribed, prepareWebPush, supportsWebPush: () => true,
}));

const worker = {};
const notification: { permission: NotificationPermission } = { permission: 'default' };

describe('Web Push reminders switch', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    notification.permission = 'default';
    vi.stubGlobal('Notification', notification);
    prepareWebPush.mockResolvedValue(worker);
    isDeviceSubscribed.mockResolvedValue(false);
    enableWebPush.mockImplementation(async () => {
      notification.permission = 'granted';
      isDeviceSubscribed.mockResolvedValue(true);
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  function renderSwitch(initialEnabled: boolean) {
    const save = vi.fn();
    function Settings() {
      const [enabled, setEnabled] = useState(initialEnabled);
      return <WebPushSettings userId="test-user" remindersEnabled={enabled} onRemindersChange={async next => {
        save(next);
        setEnabled(next);
      }} />;
    }
    render(<Settings />);
    return { save, control: () => screen.getByRole('switch', { name: 'Enable reminders' }) };
  }

  it('uses one switch to authorize this device before enabling the schedule', async () => {
    const { save, control } = renderSwitch(false);
    await waitFor(() => expect(control()).toBeEnabled());
    fireEvent.click(control());

    await waitFor(() => expect(control()).toBeChecked());
    expect(enableWebPush).toHaveBeenCalledExactlyOnceWith(worker, 'test-user');
    expect(save).toHaveBeenCalledExactlyOnceWith(true);
    expect(enableWebPush.mock.invocationCallOrder[0]).toBeLessThan(save.mock.invocationCallOrder[0]);
    expect(screen.getAllByRole('switch')).toHaveLength(1);
  });

  it('reuses an existing device subscription when reminders are turned off and back on', async () => {
    notification.permission = 'granted';
    isDeviceSubscribed.mockResolvedValue(true);
    const { save, control } = renderSwitch(true);
    await waitFor(() => expect(control()).toBeChecked());
    fireEvent.click(control());
    await waitFor(() => expect(control()).not.toBeChecked());
    await waitFor(() => expect(control()).toBeEnabled());
    fireEvent.click(control());

    await waitFor(() => expect(control()).toBeChecked());
    expect(save.mock.calls).toEqual([[false], [true]]);
    expect(enableWebPush).not.toHaveBeenCalled();
  });

  it('automatically connects a permitted device when reminders are already enabled', async () => {
    notification.permission = 'granted';
    const { save, control } = renderSwitch(true);

    await waitFor(() => expect(control()).toBeChecked());
    expect(enableWebPush).toHaveBeenCalledExactlyOnceWith(worker, 'test-user');
    expect(save).not.toHaveBeenCalled();
  });
});
