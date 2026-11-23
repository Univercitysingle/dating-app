import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ConversationListItem from './ConversationListItem';

jest.mock('../utils/formatTimestamp', () => ({
  formatTimestamp: () => '10:30 AM',
}));

jest.mock('../utils/media', () => ({
  resolvePhotoUrl: value => value || '/placeholder.webp',
  resolveWorkerPhotoUrl: () => null,
  PLACEHOLDER_IMAGE: '/placeholder.webp',
}));

describe('ConversationListItem', () => {
  const conversation = {
    roomId: 'room-123',
    otherUser: {
      name: 'Alex',
      photos: [{ url: 'https://cdn.example.test/alex.webp' }],
    },
    lastMessage: {
      messageContent: 'See you soon',
      timestamp: '2026-11-23T06:30:00.000Z',
    },
    unreadCount: 2,
  };

  it('exposes one clear accessible conversation name and lazy-loads the decorative avatar', () => {
    render(
      <MemoryRouter>
        <ConversationListItem conversation={conversation} />
      </MemoryRouter>
    );

    const link = screen.getByRole('link', { name: 'Alex, 2 unread messages' });
    const avatar = link.querySelector('img');

    expect(link).toHaveAttribute('href', '/chat/room-123');
    expect(avatar).toHaveAttribute('alt', '');
    expect(avatar).toHaveAttribute('loading', 'lazy');
    expect(avatar).toHaveAttribute('decoding', 'async');
    expect(screen.getByText('See you soon')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('does not announce an unread count when the conversation is read', () => {
    render(
      <MemoryRouter>
        <ConversationListItem conversation={{ ...conversation, unreadCount: 0 }} />
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: 'Alex' })).toBeInTheDocument();
    expect(screen.queryByLabelText('2 unread messages')).not.toBeInTheDocument();
  });
});
