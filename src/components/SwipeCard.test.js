import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import SwipeCard from './SwipeCard';

jest.mock('../hooks/useGsapEntrance', () => () => null);
jest.mock('framer-motion', () => {
  const React = require('react');
  const MotionDiv = React.forwardRef(({
    children, onTap, onDragEnd, drag, dragConstraints, whileTap, exit,
    transition, onAnimationComplete, ...props
  }, ref) => (
    <div ref={ref} onClick={onTap} {...props}>{children}</div>
  ));
  return {
    motion: { div: MotionDiv },
    useMotionValue: () => 0,
    useTransform: () => 0,
  };
});

const makeUser = (photos = [{ url: 'https://example.com/one.jpg' }]) => ({
  uid: 'member-1',
  _id: 'member-1',
  name: 'Alex',
  age: 29,
  photos,
});

describe('SwipeCard photo navigation', () => {
  const baseProps = { onVote: jest.fn(), onSwipe: jest.fn() };

  beforeEach(() => {
    baseProps.onVote.mockClear();
    baseProps.onSwipe.mockClear();
  });

  it('keeps the profile card tappable when the member has one photo', () => {
    render(<SwipeCard {...baseProps} user={makeUser()} />);
    expect(screen.queryByRole('button', { name: 'Previous profile photo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next profile photo' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('img', { name: "Alex's profile photo" }));
    expect(screen.getByRole('dialog', { name: 'Full profile for Alex' })).toBeInTheDocument();
  });

  it('shows compact photo controls only when multiple photos are available', () => {
    render(<SwipeCard {...baseProps} user={makeUser([
      { url: 'https://example.com/one.jpg' },
      { url: 'https://example.com/two.jpg' },
    ])} />);
    expect(screen.getByRole('button', { name: 'Previous profile photo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next profile photo' })).toBeInTheDocument();
  });

  it('does not render photo navigation for an empty gallery', () => {
    render(<SwipeCard {...baseProps} user={makeUser([])} />);
    expect(screen.queryByRole('button', { name: 'Previous profile photo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next profile photo' })).not.toBeInTheDocument();
  });
});
