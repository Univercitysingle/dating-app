import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getAnalyticsConsent,
  initializePostHog,
  setAnalyticsConsent,
} from '../analytics/posthog';

export default function AnalyticsConsentBanner() {
  const [consent, setConsent] = useState(getAnalyticsConsent);

  useEffect(() => {
    const storedConsent = getAnalyticsConsent();
    setConsent(storedConsent);
    if (storedConsent === 'granted') initializePostHog();
  }, []);

  const chooseConsent = (status) => {
    if (setAnalyticsConsent(status)) setConsent(status);
  };

  if (consent !== 'unset') return null;

  return (
    <section
      className="fixed inset-x-3 bottom-3 z-[100] mx-auto max-w-3xl rounded-2xl border border-gray-200 bg-white p-4 text-gray-900 shadow-2xl sm:inset-x-6 sm:bottom-6 sm:p-5"
      role="region"
      aria-label="Optional analytics consent"
      data-ph-no-capture
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 sm:pr-4">
          <h2 className="text-base font-semibold">Help improve Hart2Hart</h2>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">
            Optional product analytics help us understand which features work well.
            We only enable this after you choose to accept. We do not send message
            contents, photos, contact details or dating preferences to analytics.
            You can change your choice at any time in Privacy Settings.
          </p>
          <div className="mt-2 flex flex-wrap gap-3 text-sm">
            <Link className="font-medium text-pink-700 underline" to="/privacy-settings">Privacy settings</Link>
            <Link className="font-medium text-pink-700 underline" to="/cookies">Cookie policy</Link>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:min-w-40">
          <button
            type="button"
            onClick={() => chooseConsent('granted')}
            className="rounded-full bg-pink-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-pink-800 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:ring-offset-2"
          >
            Accept analytics
          </button>
          <button
            type="button"
            onClick={() => chooseConsent('denied')}
            className="rounded-full border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-gray-400 focus:ring-offset-2"
          >
            Reject analytics
          </button>
        </div>
      </div>
    </section>
  );
}
