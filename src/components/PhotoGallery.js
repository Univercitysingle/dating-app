import React, { useEffect, useState } from 'react';
import { resolvePhotoUrl, resolveWorkerPhotoUrl, PLACEHOLDER_IMAGE } from '../utils/media';

const PhotoGallery = ({ photos, onEdit }) => {
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const [useWorkerFallback, setUseWorkerFallback] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    const photoCount = Array.isArray(photos) ? photos.length : 0;
    setCurrentPhotoIndex(index => Math.min(index, Math.max(0, photoCount - 1)));
    setUseWorkerFallback(false);
    setImageFailed(false);
  }, [photos]);

  const handleNext = () => {
    setCurrentPhotoIndex((prevIndex) => (prevIndex + 1) % photos.length);
    setUseWorkerFallback(false);
    setImageFailed(false);
  };

  const handlePrev = () => {
    setCurrentPhotoIndex((prevIndex) => (prevIndex - 1 + photos.length) % photos.length);
    setUseWorkerFallback(false);
    setImageFailed(false);
  };

  if (!photos || photos.length === 0) {
    return (
      <div className="relative flex h-96 w-full items-center justify-center rounded-lg bg-neutral-200 dark:bg-neutral-800">
        <p className="text-neutral-500">No photos to display.</p>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="absolute right-4 top-4 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Add Photos
          </button>
        )}
      </div>
    );
  }

  const currentPhoto = photos[currentPhotoIndex];
  const photoValue = typeof currentPhoto === 'string' ? currentPhoto : currentPhoto?.url || '';
  const photoUrl = useWorkerFallback
    ? resolveWorkerPhotoUrl(photoValue)
    : resolvePhotoUrl(photoValue);

  const handleImageError = () => {
    if (!useWorkerFallback && resolveWorkerPhotoUrl(photoValue)) {
      setUseWorkerFallback(true);
      return;
    }
    setImageFailed(true);
  };

  return (
    <div className="relative h-96 w-full overflow-hidden rounded-lg shadow-lg">
      <div className="absolute left-2 right-2 top-2 z-10 flex space-x-1">
        {photos.map((_, index) => (
          <button
            key={index}
            type="button"
            onClick={() => {
              setCurrentPhotoIndex(index);
              setUseWorkerFallback(false);
              setImageFailed(false);
            }}
            aria-label={`Show photo ${index + 1} of ${photos.length}`}
            aria-current={index === currentPhotoIndex ? 'true' : undefined}
            className={`h-1 flex-1 rounded-full transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
              index === currentPhotoIndex ? 'bg-white' : 'bg-white/50'
            }`}
          />
        ))}
      </div>

      <img
        src={imageFailed ? PLACEHOLDER_IMAGE : photoUrl}
        alt={`User photo ${currentPhotoIndex + 1}`}
        className="h-full w-full object-cover"
        onError={handleImageError}
      />

      <div className="absolute inset-y-0 left-0 right-0 z-[5] flex items-center justify-between px-2 pointer-events-none">
        <button
          type="button"
          onClick={handlePrev}
          disabled={photos.length < 2}
          aria-label="Previous photo"
          className="photo-gallery-control pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-2xl font-semibold text-white shadow-lg backdrop-blur-sm hover:bg-black/65 disabled:opacity-30"
        >
          <span aria-hidden="true">‹</span>
        </button>
        <button
          type="button"
          onClick={handleNext}
          disabled={photos.length < 2}
          aria-label="Next photo"
          className="photo-gallery-control pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-2xl font-semibold text-white shadow-lg backdrop-blur-sm hover:bg-black/65 disabled:opacity-30"
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>

      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="absolute right-4 top-4 rounded-md bg-black/50 px-4 py-2 text-sm font-medium text-white hover:bg-black/75"
        >
          Edit
        </button>
      )}
    </div>
  );
};

export default PhotoGallery;
