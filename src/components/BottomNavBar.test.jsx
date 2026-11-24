import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BottomNavBar from './BottomNavBar';

describe('BottomNavBar route state', () => {
  it('keeps Messages active while viewing a chat room', () => {
    render(
      <MemoryRouter initialEntries={['/chat/room-123']}>
        <BottomNavBar />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: 'Messages' })).toHaveClass('is-active');
  });

  it('does not mark Messages active on unrelated member routes', () => {
    render(
      <MemoryRouter initialEntries={['/discover']}>
        <BottomNavBar />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: 'Messages' })).not.toHaveClass('is-active');
    expect(screen.getByRole('link', { name: 'Discover' })).toHaveClass('is-active');
  });
});
