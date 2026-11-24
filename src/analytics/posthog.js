let posthogClientPromise = null;
let initialized = false;
let currentIdentity = null;

function loadPostHogClient() {
  if (!posthogClientPromise) {
    // Split the SDK into its own same-origin chunk. It is downloaded only after
    // consent, and the no-external build never injects vendor-hosted scripts.
    posthogClientPromise = import(/* webpackChunkName: "posthog" */ 'posthog-js/dist/module.no-external')
      .then((module) => module.default)
      .catch((error) => {
        posthogClientPromise = null;
        throw error;
      });
  }
  return posthogClientPromise;
}

export const ANALYTICS_CONSENT_EVENT = 'hart2hart:analytics-consent-changed';
const CONSENT_STORAGE_KEY = 'hart2hart:analytics-consent:v1';
const CONSENT_VERSION = 1;
const EVENT_PROPERTIES = {
  page_view: ['route'],
  profile_viewed: [],
  signup_started: [],
  signup_completed: [],
  onboarding_step_completed: ['step'],
  onboarding_completed: [],
  discover_loaded: ['result_bucket'],
  like_sent: ['like_type'],
  match_created: ['like_type'],
  profile_passed: [],
  conversation_started: [],
  message_sent: [],
  voice_call_started: [],
  video_call_started: [],
  call_completed: [],
  checkout_started: ['checkout_type'],
  payment_succeeded: ['checkout_type'],
  payment_failed: ['checkout_type'],
  subscription_activated: [],
};
const SENSITIVE_PROPERTY_PATTERN = /(url|pathname|referr|host)/i;
const GEO_PROPERTIES = [
  '$ip',
  '$geoip_city_name',
  '$geoip_country_name',
  '$geoip_country_code',
  '$geoip_subdivision_1_name',
  '$geoip_subdivision_1_code',
  '$geoip_postal_code',
  '$geoip_latitude',
  '$geoip_longitude',
  '$geoip_time_zone',
];
function getConfiguration() {
  const token = String(process.env.REACT_APP_POSTHOG_KEY || '').trim();
  const hostValue = String(process.env.REACT_APP_POSTHOG_HOST || 'https://us.i.posthog.com').trim();
  if (!token) return null;

  try {
    const host = new URL(hostValue);
    if (host.protocol !== 'https:' || !/^[a-z0-9-]+\.i\.posthog\.com$/i.test(host.hostname) ||
        host.username || host.password || host.search || host.hash) return null;
    return { token, host: host.origin };
  } catch {
    return null;
  }
}

export function getAnalyticsConsent() {
  try {
    const stored = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!stored) return 'unset';
    const parsed = JSON.parse(stored);
    if (parsed?.version !== CONSENT_VERSION ||
        !['granted', 'denied'].includes(parsed?.status)) return 'unset';
    return parsed.status;
  } catch {
    return 'unset';
  }
}

const STATIC_ANALYTICS_ROUTES = new Set([
  '/',
  '/login',
  '/register',
  '/onboarding',
  '/set-initial-password',
  '/unauthorized',
  '/discover',
  '/likes',
  '/matches',
  '/conversations',
  '/profile',
  '/premium',
  '/manage-subscription',
  '/support',
  '/store',
  '/dark-fantasy',
  '/faq',
  '/safety',
  '/terms',
  '/cookies',
  '/privacy-settings',
]);

function safeRoute(pathname) {
  if (typeof pathname !== 'string') return null;
  const pathOnly = pathname.split(/[?#]/, 1)[0];
  if (pathOnly.startsWith('/admin')) return null;
  if (/^\/profile\/[^/]+\/?$/.test(pathOnly)) return '/profile/:id';
  if (/^\/chat\/[^/]+\/?$/.test(pathOnly)) return '/chat/:id';
  if (/^\/support\/tickets\/[^/]+\/?$/.test(pathOnly)) return '/support/tickets/:id';
  const normalized = pathOnly.replace(/\/+$/, '') || '/';
  return STATIC_ANALYTICS_ROUTES.has(normalized) ? normalized : null;
}

function sanitizeEventProperties(eventName, properties = {}) {
  const allowed = EVENT_PROPERTIES[eventName];
  if (!allowed) return null;
  const sanitized = {};
  allowed.forEach((key) => {
    const value = properties?.[key];
    if (key === 'step' && Number.isInteger(value) && value >= 1 && value <= 5) {
      sanitized.step = value;
    } else if (key === 'route' && typeof value === 'string') {
      const route = safeRoute(value);
      if (route) sanitized.route = route;
    } else if (['result_bucket', 'like_type', 'checkout_type'].includes(key) &&
      typeof value === 'string' && /^[a-z0-9_-]{1,32}$/i.test(value)) {
      sanitized[key] = value;
    }
  });
  return sanitized;
}

function sanitizeBeforeSend(event) {
  if (!event || !event.properties) return event;
  Object.keys(event.properties).forEach((key) => {
    if (SENSITIVE_PROPERTY_PATTERN.test(key) || GEO_PROPERTIES.includes(key)) {
      delete event.properties[key];
    }
  });
  return event;
}

export function initializePostHog() {
  if (getAnalyticsConsent() !== 'granted') return Promise.resolve(false);
  const config = getConfiguration();
  if (!config) return Promise.resolve(false);

  return loadPostHogClient().then((client) => {
    if (getAnalyticsConsent() !== 'granted') return false;
    if (!initialized) {
      client.init(config.token, {
        api_host: config.host,
        defaults: '2026-08-30',
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        capture_performance: false,
        capture_exceptions: false,
        disable_session_recording: true,
        disable_external_dependency_loading: true,
        opt_in_site_apps: false,
        opt_out_capturing_by_default: true,
        opt_out_persistence_by_default: true,
        person_profiles: 'identified_only',
        save_referrer: false,
        save_campaign_params: false,
        disable_capture_url_hashes: true,
        get_current_url: () => {
          if (typeof window === 'undefined') return '';
          const route = safeRoute(window.location.pathname);
          return route ? window.location.origin + route : window.location.origin;
        },
        before_send: sanitizeBeforeSend,
      });
      initialized = true;
    }
    if (typeof client.has_opted_out_capturing !== 'function' ||
        client.has_opted_out_capturing()) {
      client.opt_in_capturing({ captureEventName: false });
    }
    return true;
  }).catch(() => false);
}

export function setAnalyticsConsent(status) {
  if (!['granted', 'denied'].includes(status)) return false;
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({
      version: CONSENT_VERSION,
      status,
      updatedAt: new Date().toISOString(),
    }));
  } catch {
    return false;
  }

  if (status === 'granted') {
    initializePostHog();
  } else if (initialized && posthogClientPromise) {
    posthogClientPromise.then((client) => {
      client.opt_out_capturing();
      client.reset();
      client.opt_out_capturing();
    }).catch(() => {});
    currentIdentity = null;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ANALYTICS_CONSENT_EVENT));
  }
  return true;
}

export function captureAnalyticsEvent(eventName, properties = {}) {
  if (getAnalyticsConsent() !== 'granted') return false;
  const safeProperties = sanitizeEventProperties(eventName, properties);
  if (safeProperties === null) return false;
  return initializePostHog().then(async (ready) => {
    if (!ready || getAnalyticsConsent() !== 'granted') return false;
    try {
      const client = await loadPostHogClient();
      if (getAnalyticsConsent() !== 'granted') return false;
      client.capture(eventName, safeProperties);
      return true;
    } catch {
      return false;
    }
  });
}

export function capturePageView(pathname) {
  const route = safeRoute(pathname);
  if (!route) return false;
  const tracked = captureAnalyticsEvent('page_view', { route });
  if (route === '/profile/:id') {
    return Promise.resolve(tracked).then((result) => {
      captureAnalyticsEvent('profile_viewed');
      return result;
    });
  }
  return tracked;
}

export async function hashAnalyticsUserId(userId) {
  if (typeof userId !== 'string' || !userId.trim() ||
      typeof window === 'undefined' || !window.crypto?.subtle) return null;
  try {
    const bytes = new TextEncoder().encode(userId.trim());
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

export async function identifyAnalyticsUser(userId) {
  if (getAnalyticsConsent() !== 'granted' || !(await initializePostHog())) return false;
  const hashedId = await hashAnalyticsUserId(userId);
  if (!hashedId || hashedId === currentIdentity || getAnalyticsConsent() !== 'granted') return Boolean(hashedId);
  try {
    const client = await loadPostHogClient();
    if (getAnalyticsConsent() !== 'granted') return false;
    client.identify('h2h_' + hashedId);
    currentIdentity = hashedId;
    return true;
  } catch {
    return false;
  }
}

export function resetAnalyticsIdentity() {
  currentIdentity = null;
  if (!initialized || !posthogClientPromise) return;
  posthogClientPromise.then((client) => client.reset()).catch(() => {});
}
