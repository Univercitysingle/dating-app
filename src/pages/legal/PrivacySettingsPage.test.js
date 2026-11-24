import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import PrivacySettingsPage from './PrivacySettingsPage';
import { getAnalyticsConsent, setAnalyticsConsent } from '../../analytics/posthog';

jest.mock('../../analytics/posthog', () => ({
  getAnalyticsConsent: jest.fn(),
  setAnalyticsConsent: jest.fn(),
}));

jest.mock('../../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

describe('PrivacySettingsPage analytics consent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getAnalyticsConsent.mockReturnValue('unset');
    setAnalyticsConsent.mockReturnValue(true);
  });

  test('shows the stored consent state and persists an opt-in', () => {
    render(<PrivacySettingsPage />);
    const toggle = screen.getByRole('checkbox', { name: 'Share optional product analytics' });
    expect(toggle).not.toBeChecked();
    expect(screen.getByText('Consent status: Not decided')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(setAnalyticsConsent).toHaveBeenCalledWith('granted');
  });

  test('persists an opt-out when analytics are currently enabled', () => {
    getAnalyticsConsent.mockReturnValue('granted');
    render(<PrivacySettingsPage />);
    const toggle = screen.getByRole('checkbox', { name: 'Share optional product analytics' });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(setAnalyticsConsent).toHaveBeenCalledWith('denied');
  });
});
