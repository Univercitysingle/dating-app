import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { gsap } from 'gsap';
import useGsapEntrance from './useGsapEntrance';

jest.mock('gsap', () => ({
  gsap: {
    context: jest.fn((callback) => {
      callback();
      return { revert: jest.fn() };
    }),
    from: jest.fn(),
    utils: {
      toArray: jest.fn((selector, root) => Array.from(root.querySelectorAll(selector))),
    },
  },
}));

const AnimatedContent = () => {
  const ref = useGsapEntrance({ selector: '[data-animation-target]' });
  return <div ref={ref}><span data-animation-target>Content</span></div>;
};

describe('useGsapEntrance', () => {
  afterEach(() => {
    jest.clearAllMocks();
    delete window.matchMedia;
  });

  it('runs an entrance animation within its component scope and reverts it on unmount', async () => {
    const { unmount } = render(<AnimatedContent />);

    await waitFor(() => expect(gsap.context).toHaveBeenCalledTimes(1));
    expect(gsap.from).toHaveBeenCalledWith(
      [expect.any(HTMLElement)],
      expect.objectContaining({ autoAlpha: 0, y: 16 })
    );

    const context = gsap.context.mock.results[0].value;
    unmount();
    expect(context.revert).toHaveBeenCalledTimes(1);
  });

  it('does not animate when reduced motion is enabled', () => {
    window.matchMedia = jest.fn(() => ({ matches: true }));
    render(<AnimatedContent />);
    expect(gsap.context).not.toHaveBeenCalled();
  });
});
