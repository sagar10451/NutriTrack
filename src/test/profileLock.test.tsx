import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import ProfileSettings from '../pages/ProfileSettings';

vi.mock('../components/CloudAuthGate', () => ({
  useCloudAuth: () => ({ session: null, signOut: vi.fn() }),
}));

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={<><Link to="/">Dashboard</Link><ProfileSettings /></>} />
        <Route path="/" element={<Link to="/profile">Profile</Link>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function unlockProfile() {
  fireEvent.change(screen.getByLabelText('Profile password'), { target: { value: '10451' } });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
  await screen.findByRole('heading', { name: 'Personal Information' });
}

describe('Profile lock', () => {
  it('asks for the password again after navigating away and coming back', async () => {
    renderProfile();
    await unlockProfile();
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }));
    fireEvent.click(screen.getByRole('link', { name: 'Profile' }));
    expect(screen.getByLabelText('Profile password')).toHaveValue('');
    expect(screen.queryByRole('heading', { name: 'Personal Information' })).toBeNull();
  });

  it('locks when the app goes into the background', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    renderProfile();
    try {
      await unlockProfile();
      visibility.mockReturnValue('hidden');
      fireEvent(document, new Event('visibilitychange'));
      visibility.mockReturnValue('visible');
      fireEvent(document, new Event('visibilitychange'));
      expect(screen.getByLabelText('Profile password')).toHaveValue('');
      expect(screen.queryByRole('heading', { name: 'Personal Information' })).toBeNull();
    } finally {
      visibility.mockRestore();
    }
  });
});
