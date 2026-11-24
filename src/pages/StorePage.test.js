import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '../api/apiClient';
import { useAuth } from '../context/AuthContext';
import StorePage from './StorePage';

jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() }
}));

describe('StorePage membership catalogue safety', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuth.mockReturnValue({ user: { uid: 'test-user' } });
    apiClient.get.mockResolvedValue([]);
  });

  test('shows the effective backend membership and its active entitlements', async () => {
    apiClient.get.mockImplementation((path) => {
      if (path === '/users/me/subscriptions') return Promise.resolve([]);
      if (path === '/users/me/entitlements') return Promise.resolve({
        tier: 'gold',
        status: 'active',
        expiresAt: '2026-12-21T12:00:00.000Z',
        features: { unlimitedLikes: true, unlimitedUndo: true, seeLikes: true },
        limits: { dailyLikes: null }
      });
      return Promise.reject(new Error('Unexpected request'));
    });

    render(<MemoryRouter initialEntries={['/store']}><StorePage /></MemoryRouter>);

    expect(await screen.findByText(/Your current membership:/i)).toHaveTextContent('gold');
    expect(screen.getByText(/Unlimited likes are enabled/i)).toBeInTheDocument();
    expect(screen.getByText(/See Who Likes You is enabled/i)).toBeInTheDocument();
  });

  test('renders active passes when entitlements are returned in a wrapped payload', async () => {
    apiClient.get.mockImplementation((path) => {
      if (path === '/users/me/subscriptions') return Promise.resolve([]);
      if (path === '/users/me/entitlements') return Promise.resolve({ entitlements: {
        tier: 'gold',
        optionalPasses: [{ id: 'travel-pass-7d', name: 'Travel Pass', accessUntil: '2026-12-01T00:00:00.000Z' }],
        features: {}, limits: {}
      } });
      return Promise.reject(new Error('Unexpected request'));
    });

    render(<MemoryRouter initialEntries={['/store']}><StorePage /></MemoryRouter>);

    expect(await screen.findByText(/Your active passes/i)).toBeInTheDocument();
    expect(screen.getByText(/Travel Pass: access until/i)).toBeInTheDocument();
  });

  test('accepts the wrapped subscription response without losing active membership status', async () => {
    apiClient.get.mockImplementation((path) => {
      if (path === '/users/me/subscriptions') return Promise.resolve({ subscriptions: [
        { status: 'active', plan: 'gold', endDate: '2026-12-21T12:00:00.000Z' }
      ] });
      if (path === '/users/me/entitlements') return Promise.resolve({
        tier: 'gold', status: 'active', features: {}, limits: {}
      });
      return Promise.reject(new Error('Unexpected request'));
    });

    render(<MemoryRouter initialEntries={['/store']}><StorePage /></MemoryRouter>);

    expect(await screen.findByText(/Memberships currently provide 30 days of access/i)).toBeInTheDocument();
    expect(screen.getByText(/Access expires/i)).toBeInTheDocument();
  });

  test('activates a monthly profile boost and refreshes remaining allowance', async () => {
    const activeEntitlements = {
      tier: 'gold',
      status: 'active',
      features: { monthlyBoosts: true },
      limits: { monthlyBoosts: 1, monthlyBoostsRemaining: 1 }
    };
    const exhaustedEntitlements = {
      ...activeEntitlements,
      limits: { monthlyBoosts: 1, monthlyBoostsRemaining: 0 }
    };
    apiClient.get.mockImplementation((path) => {
      if (path === '/users/me/subscriptions') return Promise.resolve([]);
      if (path === '/users/me/entitlements') {
        return Promise.resolve(apiClient.post.mock.calls.length ? exhaustedEntitlements : activeEntitlements);
      }
      return Promise.reject(new Error('Unexpected request'));
    });
    apiClient.post.mockResolvedValue({ boosted: true, boostExpiresAt: '2026-11-21T20:30:00.000Z' });

    render(<MemoryRouter initialEntries={['/store']}><StorePage /></MemoryRouter>);
    const boostButton = await screen.findByRole('button', { name: /activate profile boost/i });
    fireEvent.click(boostButton);

    expect(await screen.findByText(/your profile boost is active until/i)).toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledWith('/profile/boost', {});
    expect(await screen.findByText(/0 boosts remaining this month/i)).toBeInTheDocument();
  });

  test('offers independent USD optional-pass checkout alongside membership checkout', async () => {
    apiClient.post.mockRejectedValue(new Error('USD checkout is not available yet.'));
    render(<MemoryRouter initialEntries={['/store']}><StorePage /></MemoryRouter>);

    expect(screen.getByText(/You’ll be redirected to a secure payment page/i)).toBeInTheDocument();
    expect(screen.queryByText(/WebXPay|USD settlement approval/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/LKR/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Free' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Plus' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Gold' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Platinum' })).toBeInTheDocument();
    expect(screen.getByText('5 Super Likes each week')).toBeInTheDocument();
    expect(screen.getByText('1 Profile Boost each month')).toBeInTheDocument();
    expect(screen.getByText('2 Profile Boosts each month')).toBeInTheDocument();
    expect(screen.getByText('Priority Likes')).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.tagName === 'P' && element.className.includes('text-3xl') && element.textContent.includes('3.99 USD'))).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.tagName === 'P' && element.className.includes('text-3xl') && element.textContent.includes('7.99 USD'))).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.tagName === 'P' && element.className.includes('text-3xl') && element.textContent.includes('11.99 USD'))).toBeInTheDocument();
    expect(screen.queryByText(/Annual option:/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Travel Pass' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Privacy Pass' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Visibility Pass' })).toBeInTheDocument();

    const subscribe = screen.getByRole('button', { name: 'Subscribe to Plus' });
    expect(subscribe).toBeEnabled();
    fireEvent.click(subscribe);
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('/subscription', { plan: 'plus', currency: 'USD' }));
    expect(await screen.findByText(/We could not start checkout\. Please try again\./i)).toBeInTheDocument();

    const passButton = screen.getAllByRole('button', { name: 'Buy pass' })[0];
    expect(passButton).toBeEnabled();
    fireEvent.click(passButton);
    await waitFor(() => expect(apiClient.post).toHaveBeenLastCalledWith('/purchase/store-item', {
      itemId: 'travel-pass-7d',
      currency: 'USD'
    }));
    expect(await screen.findByText(/We could not start checkout\. Please try again\./i)).toBeInTheDocument();

    const extras = screen.getAllByRole('button', { name: 'Buy now' });
    expect(extras).toHaveLength(3);
    expect(extras.every((button) => !button.disabled)).toBe(true);
    fireEvent.click(extras[0]);
    await waitFor(() => expect(apiClient.post).toHaveBeenLastCalledWith('/purchase/store-item', {
      itemId: 'super-like-5',
      currency: 'USD'
    }));
  });
});

describe('StorePage payment return handling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuth.mockReturnValue({ user: { uid: 'test-user' } });
    apiClient.get.mockImplementation((path) => {
      if (path === '/users/me/subscriptions') return Promise.resolve([]);
      if (path.startsWith('/purchase/status/')) return Promise.reject(new Error('Not a purchase'));
      if (path.startsWith('/subscription/status/')) return Promise.resolve({ status: 'cancelled', plan: 'monthly' });
      return Promise.reject(new Error('Unexpected request'));
    });
  });

  test('shows a retry-safe message and clears the return query after a declined subscription', async () => {
    window.history.replaceState({}, '', '/premium?purchaseId=507f1f77bcf86cd799439011');

    render(
      <MemoryRouter initialEntries={['/premium?purchaseId=507f1f77bcf86cd799439011']}>
        <StorePage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/payment was declined or cancelled/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.search).toBe('');
    });
    expect(apiClient.get).toHaveBeenCalledWith('/subscription/status/507f1f77bcf86cd799439011');
  });

  test('warns users not to pay again when a late successful payment needs refund review', async () => {
    apiClient.get.mockImplementation((path) => {
      if (path === '/users/me/subscriptions') return Promise.resolve([]);
      if (path.startsWith('/purchase/status/')) return Promise.reject(new Error('Not a purchase'));
      if (path.startsWith('/subscription/status/')) return Promise.resolve({ status: 'refund_required' });
      return Promise.reject(new Error('Unexpected request'));
    });

    window.history.replaceState({}, '', '/premium?purchaseId=507f1f77bcf86cd799439012');
    render(
      <MemoryRouter initialEntries={['/premium?purchaseId=507f1f77bcf86cd799439012']}>
        <StorePage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/flagged for refund review/i)).toBeInTheDocument();
    expect(screen.getByText(/do not pay again/i)).toBeInTheDocument();
  });
});
