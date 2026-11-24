import posthog from 'posthog-js/dist/module.no-external';
import {
  captureAnalyticsEvent,
  capturePageView,
  getAnalyticsConsent,
  initializePostHog,
  setAnalyticsConsent,
} from './posthog';

jest.mock('posthog-js/dist/module.no-external', () => ({
  __esModule: true,
  default: {
    init: jest.fn(),
    has_opted_out_capturing: jest.fn(() => true),
    opt_in_capturing: jest.fn(),
    opt_out_capturing: jest.fn(),
    capture: jest.fn(),
    reset: jest.fn(),
    identify: jest.fn(),
  },
}));

describe('PostHog consent and privacy controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
    process.env.REACT_APP_POSTHOG_KEY = 'phc_test_public_key';
    process.env.REACT_APP_POSTHOG_HOST = 'https://us.i.posthog.com';
    jest.clearAllMocks();
  });

  test('does not initialize or capture before explicit consent', async () => {
    expect(getAnalyticsConsent()).toBe('unset');
    await expect(initializePostHog()).resolves.toBe(false);
    expect(captureAnalyticsEvent('signup_started')).toBe(false);
    expect(posthog.init).not.toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  test('initializes only after consent and disables automatic collection', async () => {
    expect(setAnalyticsConsent('granted')).toBe(true);
    await initializePostHog();
    expect(getAnalyticsConsent()).toBe('granted');
    expect(posthog.init).toHaveBeenCalledTimes(1);
    const options = posthog.init.mock.calls[0][1];
    expect(options.autocapture).toBe(false);
    expect(options.capture_pageview).toBe(false);
    expect(options.capture_pageleave).toBe(false);
    expect(options.disable_session_recording).toBe(true);
    expect(options.opt_out_capturing_by_default).toBe(true);
    expect(posthog.opt_in_capturing).toHaveBeenCalledWith({ captureEventName: false });
    const beforeSend = options.before_send;
    const event = {
      event: 'page_view',
      properties: {
        route: '/chat/:id',
        '$current_url': 'https://dating-app-staging.pages.dev/chat/private-room?token=secret',
        '$initial_pathname': '/chat/private-room',
        '$url': 'https://dating-app-staging.pages.dev/chat/private-room',
        '$referrer': 'https://private.example/',
        '$ip': '203.0.113.10',
        '$geoip_latitude': 25.2,
      },
    };
    expect(beforeSend(event).properties).toEqual({ route: '/chat/:id' });
  });

  test('allows only explicitly approved events and property values', async () => {
    setAnalyticsConsent('granted');
    await initializePostHog();
    expect(await captureAnalyticsEvent('like_sent', {
      like_type: 'standard',
      targetUserId: 'private-user-id',
      email: 'person@example.com',
    }))).toBe(true);
    expect(posthog.capture).toHaveBeenCalledWith('like_sent', { like_type: 'standard' });
    expect(captureAnalyticsEvent('unknown_event', { email: 'person@example.com' })).toBe(false);
  });

  test('does not capture private route identifiers or query strings in page views', async () => {
    setAnalyticsConsent('granted');
    await initializePostHog();
    expect(await capturePageView('/chat/private-room-id?token=secret')).toBe(true);
    expect(posthog.capture).toHaveBeenCalledWith('page_view', { route: '/chat/:id' });
    expect(capturePageView('/admin/users/private-user-id')).toBe(false);
    expect(capturePageView('/profile/private-user-id/edit')).toBe(false);
  });

  test('revokes capture and resets the analytics identity', async () => {
    setAnalyticsConsent('granted');
    await initializePostHog();
    expect(setAnalyticsConsent('denied')).toBe(true);
    await Promise.resolve();
    expect(getAnalyticsConsent()).toBe('denied');
    expect(posthog.opt_out_capturing).toHaveBeenCalled();
    expect(posthog.reset).toHaveBeenCalled();
  });
});
