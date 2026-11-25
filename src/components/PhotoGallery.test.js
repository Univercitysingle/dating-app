import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import PhotoGallery from './PhotoGallery';

describe('PhotoGallery', () => {
  const photos = [
    { url: 'https://example.com/photo1.jpg' },
    { url: 'https://example.com/photo2.jpg' },
    { url: 'https://example.com/photo3.jpg' },
  ];

  it('renders the first photo by default', () => {
    render(<PhotoGallery photos={photos} />);
    expect(screen.getByAltText('User photo 1')).toBeInTheDocument();
  });

  it('navigates to the next photo on right click', () => {
    render(<PhotoGallery photos={photos} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(screen.getByAltText('User photo 2')).toBeInTheDocument();
  });

  it('navigates to the previous photo on left click', () => {
    render(<PhotoGallery photos={photos} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous photo' }));
    expect(screen.getByAltText('User photo 1')).toBeInTheDocument();
  });

  it('loops back to the first photo from the last photo', () => {
    render(<PhotoGallery photos={photos} />);
    const nextButton = screen.getByRole('button', { name: 'Next photo' });
    fireEvent.click(nextButton);
    fireEvent.click(nextButton);
    fireEvent.click(nextButton);
    expect(screen.getByAltText('User photo 1')).toBeInTheDocument();
  });

  it('keeps the selected photo index valid when the photo list shrinks', () => {
    const { rerender } = render(<PhotoGallery photos={photos} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(screen.getByAltText('User photo 3')).toBeInTheDocument();

    rerender(<PhotoGallery photos={photos.slice(0, 2)} />);
    expect(screen.getByAltText('User photo 2')).toBeInTheDocument();
    expect(screen.queryByAltText('User photo 3')).not.toBeInTheDocument();
  });

  it('renders the correct number of indicator bars', () => {
    render(<PhotoGallery photos={photos} />);
    const indicators = screen.getByAltText('User photo 1').previousSibling;
    expect(indicators.children.length).toBe(3);
  });
});


describe('PhotoGallery accessibility', () => {
  const accessibilityPhotos = [
    { url: 'https://example.com/photo1.jpg' },
    { url: 'https://example.com/photo2.jpg' },
    { url: 'https://example.com/photo3.jpg' },
  ];

  it('provides keyboard-operable previous, next and direct photo controls', () => {
    render(<PhotoGallery photos={accessibilityPhotos} />);
    expect(screen.getByRole('button', { name: 'Previous photo' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next photo' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Show photo 3 of 3' }));
    expect(screen.getByAltText('User photo 3')).toBeInTheDocument();
  });

  it('disables navigation controls when only one photo exists', () => {
    render(<PhotoGallery photos={[accessibilityPhotos[0]]} />);
    expect(screen.getByRole('button', { name: 'Previous photo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next photo' })).toBeDisabled();
  });
});
