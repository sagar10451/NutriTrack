import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import Dashboard from '../pages/Dashboard';
import { updateProfile } from '../repositories/profile';

describe('Dashboard calcium reference', () => {
  beforeEach(async () => {
    await db.foodLogs.clear();
    await db.userProfile.clear();
  });

  it('shows zero logged calcium against the adult male reference', async () => {
    render(<Dashboard />);
    const calcium = await screen.findByRole('button', { name: /^Calcium/ });
    expect(calcium).toHaveTextContent('0/1000 mg');
    expect(calcium).toHaveTextContent('Men 19–70');
  });

  it('shows the higher adult male reference for ages 71 and older', async () => {
    await updateProfile({ age: 71 });
    render(<Dashboard />);
    const calcium = await screen.findByRole('button', { name: /^Calcium/ });
    await waitFor(() => expect(calcium).toHaveTextContent('0/1200 mg'));
    expect(calcium).toHaveTextContent('Men 71+');
  });
});
