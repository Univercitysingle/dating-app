import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AnalyticsConsentBanner from './AnalyticsConsentBanner';
import { getAnalyticsConsent, initializePostHog, setAnalyticsConsent } from '../analytics/posthog';

jest.mock('../analytics/posthog', () => ({
  getAnalyticsConsent: jest.fn(),
  initializePostHog: jest.fn(),
  setAnalyticsConsent: jest.fn(),
}));

describe('AnalyticsConsentBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getAnalyticsConsent.mockReturnValue('unset');
    setAnalyticsConsent.mockReturnValue(true);
  });

  test('requires an explicit choice and offers accept and reject', () => {
    render(<MemoryRouter><AnalyticsConsentBanner /></MemoryRouter>);
    expect(screen.getByRole('region', { name: 'Optional analytics consent' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reject analytics' }));
    expect(setAnalyticsConsent).toHaveBeenCalledWith('denied');
    expect(initializePostHog).not.toHaveBeenCalled();
  });

  test('enables analytics only after the visitor accepts', () => {
    render(<MemoryRouter><AnalyticsConsentBanner /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Accept analytics' }));
    expect(setAnalyticsConsent).toHaveBeenCalledWith('granted');
  });

  test('does not render after a stored consent decision', () => {
    getAnalyticsConsent.mockReturnValue('denied');
    const { container } = render(<MemoryRouter><AnalyticsConsentBanner /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });
});
