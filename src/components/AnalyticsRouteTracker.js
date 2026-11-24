import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  ANALYTICS_CONSENT_EVENT,
  capturePageView,
  getAnalyticsConsent,
  identifyAnalyticsUser,
  initializePostHog,
  resetAnalyticsIdentity,
} from '../analytics/posthog';

export default function AnalyticsRouteTracker() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const userId = user?.uid || user?._id || user?.id || null;

  useEffect(() => {
    if (getAnalyticsConsent() === 'granted') {
      initializePostHog();
      capturePageView(pathname);
    }
  }, [pathname]);

  useEffect(() => {
    if (getAnalyticsConsent() !== 'granted') return;
    if (userId) identifyAnalyticsUser(String(userId));
    else resetAnalyticsIdentity();
  }, [userId]);

  useEffect(() => {
    const handleConsentChange = () => {
      if (getAnalyticsConsent() === 'granted') {
        initializePostHog();
        if (userId) identifyAnalyticsUser(String(userId));
        capturePageView(pathname);
      } else {
        resetAnalyticsIdentity();
      }
    };
    window.addEventListener(ANALYTICS_CONSENT_EVENT, handleConsentChange);
    return () => window.removeEventListener(ANALYTICS_CONSENT_EVENT, handleConsentChange);
  }, [pathname, userId]);

  return null;
}
