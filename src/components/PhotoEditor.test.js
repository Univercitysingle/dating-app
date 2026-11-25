import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import PhotoEditor from './PhotoEditor';
import apiClient from '../api/apiClient';

// Mock the apiClient
jest.mock('../api/apiClient');

// Mock the PhotoUploader component
const mockOnUploadComplete = jest.fn();
jest.mock('./PhotoUploader', () => (props) => {
  // Assign the prop to the mock function so we can access it in the test
  if (props.onUploadComplete) {
    mockOnUploadComplete.mockImplementation(props.onUploadComplete);
  }
  return <div data-testid="photo-uploader-mock" />;
});

describe('PhotoEditor', () => {
  const initialPhotos = [
    { url: 'https://example.com/photo1.jpg', order: 1 },
    { url: 'https://example.com/photo2.jpg', order: 2 },
    { url: 'https://example.com/photo3.jpg', order: 3 },
  ];

  const onSave = jest.fn();
  const onCancel = jest.fn();

  beforeEach(() => {
    // Clear all mocks before each test
    jest.clearAllMocks();
  });

  test('renders with initial photos and PhotoUploader', () => {
    render(<PhotoEditor photos={initialPhotos} onSave={onSave} onCancel={onCancel} />);

    expect(screen.getAllByRole('img')).toHaveLength(3);
    expect(screen.getByTestId('photo-uploader-mock')).toBeInTheDocument();
  });

  test('calls onCancel when cancel button is clicked', () => {
    render(<PhotoEditor photos={initialPhotos} onSave={onSave} onCancel={onCancel} />);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test('calls apiClient.delete when delete button is clicked and updates photos', async () => {
    const remainingPhotos = initialPhotos.slice(1);
    apiClient.delete.mockResolvedValue({ photos: remainingPhotos });

    const onPhotosChange = jest.fn();
    const { rerender } = render(<PhotoEditor photos={initialPhotos} onSave={onSave} onCancel={onCancel} onPhotosChange={onPhotosChange} />);

    // Click the delete button on the first photo
    const deleteButtons = screen.getAllByText('X');
    fireEvent.click(deleteButtons[0]);

    await waitFor(() => {
      // The full URL should be sent to the backend now
      expect(apiClient.delete).toHaveBeenCalledWith('/users/photos', { photoUrl: 'https://example.com/photo1.jpg' });
    });
    expect(onPhotosChange).toHaveBeenCalledWith(remainingPhotos);

    // Rerender with the new photos from the mocked API response
    rerender(<PhotoEditor photos={remainingPhotos} onSave={onSave} onCancel={onCancel} />);

    await waitFor(() => {
      // After deleting and rerendering, there should be 2 photos left
      expect(screen.getAllByRole('img')).toHaveLength(2);
    });
  });

  test('does not allow deleting the last photo', () => {
    render(<PhotoEditor photos={[{ url: 'https://example.com/photo1.jpg', order: 1 }]} onSave={onSave} onCancel={onCancel} />);
    const deleteButton = screen.getByText('X');
    expect(deleteButton).toBeDisabled();
  });

  test('calls apiClient.put with the correct photo order on save', async () => {
    render(<PhotoEditor photos={initialPhotos} onSave={onSave} onCancel={onCancel} />);

    // The component should extract the keys from the URLs before sending
    const expectedPhotosPayload = initialPhotos.map((photo, order) => ({
      ...photo,
      url: photo.url.substring(photo.url.lastIndexOf('/') + 1),
      order
    }));

    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => {
      expect(apiClient.put).toHaveBeenCalledWith('/users/photos/order', { photos: expectedPhotosPayload });
    });

    // Also check if the onSave prop function is called
    await waitFor(() => {
        expect(onSave).toHaveBeenCalled();
    });
  });

  test('moves photos earlier and later before saving the order', async () => {
    apiClient.put.mockResolvedValue({ photos: [] });
    render(<PhotoEditor photos={initialPhotos} onSave={onSave} onCancel={onCancel} />);

    expect(screen.getByRole('button', { name: 'Move photo 1 up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move photo 3 down' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Move photo 2 up' }));
    expect(screen.getByRole('img', { name: 'User photo 1' })).toHaveAttribute('src', 'https://example.com/photo2.jpg');

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/users/photos/order', {
      photos: [
        { url: 'photo2.jpg', order: 0 },
        { url: 'photo1.jpg', order: 1 },
        { url: 'photo3.jpg', order: 2 }
      ]
    }));
  });

  test('adds a new photo when upload is complete', async () => {
    const onPhotosChange = jest.fn();
    render(<PhotoEditor photos={initialPhotos} onSave={onSave} onCancel={onCancel} onPhotosChange={onPhotosChange} />);

    // Simulate the uploader calling the onUploadComplete callback with the new API response structure
    act(() => {
      mockOnUploadComplete({
        success: true,
        fileUrl: 'new-photo.jpg',
        cdnUrl: 'https://dateme.enadoctemp.workers.dev/new-photo.jpg'
      });
    });

    await waitFor(() => {
      const images = screen.getAllByRole('img');
      expect(images).toHaveLength(4);
      expect(images[3]).toHaveAttribute('src', 'https://dateme.enadoctemp.workers.dev/new-photo.jpg');
    });
    expect(onPhotosChange).toHaveBeenCalledWith([
      ...initialPhotos,
      { url: 'https://dateme.enadoctemp.workers.dev/new-photo.jpg', order: 3, size: 0 }
    ]);
  });
});


  test('normalizes legacy string photo URLs before editing and saving', async () => {
    const onSave = jest.fn();
    const onCancel = jest.fn();
    apiClient.put.mockResolvedValue({});
    render(<PhotoEditor photos={['https://example.com/legacy-photo.jpg']} onSave={onSave} onCancel={onCancel} />);

    expect(screen.getByRole('img', { name: 'User photo 1' })).toHaveAttribute('src', 'https://example.com/legacy-photo.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith('/users/photos/order', {
      photos: [{ url: 'legacy-photo.jpg', order: 0 }]
    }));
  });
