import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminLayout from './AdminLayout';

jest.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'admin-test', role: 'admin', name: 'Test Admin' },
    isLoading: false,
    logout: jest.fn().mockResolvedValue(undefined),
  }),
}));

describe('AdminLayout CSP-safe sidebar sizing', () => {
  it('uses stylesheet utility classes for the expanded and collapsed sidebar widths', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <AdminLayout />
      </MemoryRouter>
    );

    const sidebar = container.querySelector('aside > div');
    expect(sidebar).toHaveClass('w-[272px]');
    expect(sidebar).not.toHaveAttribute('style');

    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(sidebar).toHaveClass('w-[88px]');
    expect(sidebar).not.toHaveAttribute('style');
  });
});
