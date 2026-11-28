import { useEffect, useRef, useState } from 'react';
import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

export default function VisualSearch({ onResults }) {
  const [selectedImage, setSelectedImage] = useState(null);
  const [searching, setSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (selectedImage?.previewUrl) {
        URL.revokeObjectURL(selectedImage.previewUrl);
      }
    };
  }, [selectedImage]);

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setSelectedImage(null);
      setErrorMessage('Choose an image file to continue.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setSelectedImage(null);
      setErrorMessage('Choose an image smaller than 10 MB.');
      return;
    }

    setErrorMessage('');
    setSelectedImage({
      file,
      previewUrl: URL.createObjectURL(file)
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedImage || searching) return;

    const formData = new FormData();
    formData.append('image', selectedImage.file);

    setSearching(true);
    setErrorMessage('');
    try {
      const res = await axios.post(`${API_BASE_URL}/products/visual-search`, formData);
      onResults(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      setErrorMessage(
        error.response?.data?.message || 'We could not complete your search. Please try again.'
      );
    } finally {
      setSearching(false);
    }
  };

  return (
    <form className="search-panel" onSubmit={handleSubmit}>
      <div className="search-panel-heading">
        <strong>Upload an image</strong>
      </div>

      <input
        ref={fileInputRef}
        className="visually-hidden"
        type="file"
        accept="image/*"
        aria-label="Choose an image to search"
        onChange={handleFileChange}
      />

      {selectedImage ? (
        <div className="upload-preview">
          <img src={selectedImage.previewUrl} alt="Preview of the image you selected" />
          <div className="upload-preview-info">
            <strong>{selectedImage.file.name}</strong>
            <span>{(selectedImage.file.size / (1024 * 1024)).toFixed(2)} MB · Ready to search</span>
          </div>
          <button
            className="preview-remove"
            type="button"
            onClick={() => {
              setSelectedImage(null);
              setErrorMessage('');
            }}
          >
            Remove
          </button>
        </div>
      ) : (
        <button
          className="upload-zone"
          type="button"
          onClick={() => fileInputRef.current?.click()}
        >
          <span className="upload-zone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14.5v4A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-4" />
            </svg>
          </span>
          <span className="upload-zone-copy">
            <strong>Choose an image to get started</strong>
            <small>JPG, PNG or WebP · Up to 10 MB</small>
          </span>
        </button>
      )}

      {errorMessage && <p className="search-error" role="alert">{errorMessage}</p>}

      <button className="search-submit" type="submit" disabled={!selectedImage || searching}>
        {searching ? 'Finding your matches...' : 'Search similar pieces'}
        {!searching && (
          <svg aria-hidden="true" viewBox="0 0 20 20">
            <path d="M3.5 10h12M10.5 5l5 5-5 5" />
          </svg>
        )}
      </button>
    </form>
  );
}
