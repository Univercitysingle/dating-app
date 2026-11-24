import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import Profile from './Profile';
import PhotoGallery from '../components/PhotoGallery';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { ThemeProvider } from '../context/ThemeContext';
import apiClient from '../api/apiClient';

jest.mock('../context/AuthContext');
jest.mock('../context/SocketContext');
jest.mock('../components/PersonalityQuizSummary', () => () => <div>PersonalityQuizSummary</div>);
jest.mock('../api/apiClient', () => ({
  get: jest.fn(),
  put: jest.fn(),
}));

const mockUser = {
  uid: 'test-user-id',
  name: 'Test User',
  age: 25,
  email: 'test@test.com',
  gender: 'Man',
  preference: 'Woman',
  education: 'University',
  relationshipGoals: 'Long-term relationship',
  photos: [{ url: 'https://example.com/photo1.jpg' }],
  profilePrompts: [],
  interests: [],
  personalityQuizResults: {},
  audioBioUrl: '',
  lifestyle: {},
  badges: {},
  spotifyRefreshToken: null,
  mobileNumber: '+1234567890',
};

const renderWithProviders = (component) => {
  return render(
    <BrowserRouter>
      <ThemeProvider>
        {component}
      </ThemeProvider>
    </BrowserRouter>
  );
};

describe('Profile page', () => {
  beforeEach(() => {
    useAuth.mockReturnValue({ user: mockUser, logout: jest.fn(), setUser: jest.fn() });
    useSocket.mockReturnValue({
      socket: {
        emit: jest.fn(),
        on: jest.fn(),
        off: jest.fn(),
      },
    });
    apiClient.get.mockResolvedValue(mockUser);
  });

  it('does not request Desires & Discovery until an adult date of birth is present', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/users/me'));
    expect(apiClient.get).not.toHaveBeenCalledWith('/users/me/desires');
    expect(screen.getByText('Add your date of birth to continue')).toBeInTheDocument();
  });

  it('renders the Tinder-inspired profile header, completion meter and section tabs', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/users/me'));
    expect(screen.getByRole('heading', { name: 'My profile' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Profile strength' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'My profile' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /log out/i })).toBeInTheDocument();
  });

  it('renders the 3-dot menu', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(screen.queryByText(/Loading profile.../i)).not.toBeInTheDocument());
    const menuButton = screen.getByRole('button', { name: /menu/i });
    expect(menuButton).toBeInTheDocument();
  });

  it('opens the menu on click', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(screen.queryByText(/Loading profile.../i)).not.toBeInTheDocument());
    const menuButton = screen.getByRole('button', { name: /menu/i });
    fireEvent.click(menuButton);
    expect(screen.getByText('Edit Profile')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Settings' })).toBeInTheDocument();
  });

  it('enters edit mode when "Edit Profile" is clicked', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(screen.queryByText(/Loading profile.../i)).not.toBeInTheDocument());
    const menuButton = screen.getByRole('button', { name: /menu/i });
    fireEvent.click(menuButton);
    const editButton = screen.getByText('Edit Profile');
    fireEvent.click(editButton);
    // After clicking edit, the save buttons should be visible
    expect(screen.getByText('Save All Changes')).toBeInTheDocument();
  });

  it('uses the complete country calling code directory in the profile editor', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/users/me'));
    fireEvent.click(screen.getByRole('button', { name: /menu/i }));
    fireEvent.click(screen.getByText('Edit Profile'));

    const countryCodeSelect = screen.getByRole('combobox', { name: 'Country calling code' });
    expect(countryCodeSelect).toHaveTextContent('Afghanistan (+93)');
    expect(countryCodeSelect).toHaveTextContent('United Arab Emirates (+971)');
  });

  it('keeps countries with shared calling codes independently selectable', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/users/me'));
    fireEvent.click(screen.getByRole('button', { name: /menu/i }));
    fireEvent.click(screen.getByText('Edit Profile'));

    const countryCodeSelect = screen.getByRole('combobox', { name: 'Country calling code' });
    fireEvent.change(countryCodeSelect, { target: { value: 'CA' } });
    expect(countryCodeSelect).toHaveValue('CA');
    expect(countryCodeSelect).toHaveTextContent('Canada (+1)');
    fireEvent.change(countryCodeSelect, { target: { value: 'US' } });
    expect(countryCodeSelect).toHaveValue('US');
  });

  it('allows an existing member to add a missing adult date of birth', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/users/me'));
    fireEvent.click(screen.getByRole('button', { name: /menu/i }));
    fireEvent.click(screen.getByText('Edit Profile'));

    const birthdayInput = screen.getByLabelText(/date of birth/i);
    fireEvent.change(birthdayInput, { target: { value: '1990-01-01' } });
    fireEvent.click(screen.getByText('Save All Changes'));

    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(
      '/users/me',
      expect.objectContaining({ birthday: '1990-01-01' })
    ));
  });

  it('switches to the settings tab when "Settings" is clicked', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(screen.queryByText(/Loading profile.../i)).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /log out/i })).toBeInTheDocument();
  });

  it('groups Personality Type and Interests inside the Lifestyle section', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(screen.queryByText(/Loading profile.../i)).not.toBeInTheDocument());

    const lifestyleHeading = screen.getByRole('heading', { name: 'Lifestyle' });
    expect(lifestyleHeading).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Personality Type' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Interests' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Personality Type', level: 2 })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Interests', level: 2 })).not.toBeInTheDocument();
  });

  it('does not render the Social Media section', async () => {
    renderWithProviders(<Profile />);
    await waitFor(() => expect(screen.queryByText(/Loading profile.../i)).not.toBeInTheDocument());
    expect(screen.queryByText('Social Media')).not.toBeInTheDocument();
  });
});

describe('PhotoGallery permissions', () => {
  it('hides edit controls when viewing another member profile', () => {
    render(<PhotoGallery photos={[{ url: 'https://example.com/photo.jpg' }]} onEdit={null} />);
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Photos' })).not.toBeInTheDocument();
  });

  it('keeps photo editing available to the profile owner', () => {
    render(<PhotoGallery photos={[{ url: 'https://example.com/photo.jpg' }]} onEdit={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('hides Add Photos on an empty member gallery', () => {
    render(<PhotoGallery photos={[]} onEdit={null} />);
    expect(screen.getByText('No photos to display.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Photos' })).not.toBeInTheDocument();
  });
});
