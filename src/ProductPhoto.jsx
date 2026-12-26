import React, { useEffect, useRef, useState } from "react";
import { maxPhotoBytes, photoTypes } from "./productPhotos.js";

export function ProductPhoto({ id, preview, alt = "" }) {
  const src = preview || (id && "/api/photos/" + encodeURIComponent(id));
  const [failed, setFailed] = useState(null);
  return src && failed !== src ? (
    <img
      className="product-photo"
      src={src}
      alt={alt}
      loading={alt ? "eager" : "lazy"}
      onError={() => setFailed(src)}
    />
  ) : (
    <span
      className="product-photo empty"
      role="img"
      aria-label="Photo required"
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <circle cx="9" cy="10" r="1.5" />
        <path d="m4 18 5-5 3 3 4-5 5 6" />
      </svg>
    </span>
  );
}

export function PhotoPicker({ id, file, onChange }) {
  const input = useRef(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function select(event) {
    const chosen = event.target.files[0];
    event.target.value = "";
    if (!chosen) return;
    if (!photoTypes.includes(chosen.type) || !chosen.size)
      return setError("Choose a JPEG, PNG or WebP photo.");
    if (chosen.size > maxPhotoBytes)
      return setError("Choose a photo of 5 MB or less.");
    setError("");
    onChange(chosen);
  }

  return (
    <div className="photo-picker">
      <ProductPhoto
        id={id}
        preview={file && preview}
        alt="Product photo preview"
      />
      <div>
        <input
          hidden
          type="file"
          ref={input}
          aria-label="Product photo"
          accept={photoTypes.join(",")}
          onChange={select}
        />
        <button
          type="button"
          className="button ghost"
          onClick={() => input.current.click()}
          aria-describedby="photo-hint"
        >
          {id || file ? "Replace photo" : "Upload photo"}
        </button>
        {file && (
          <button
            type="button"
            className="undo-photo"
            onClick={() => {
              setError("");
              onChange(null);
            }}
          >
            Undo
          </button>
        )}
        <small id="photo-hint">
          {!file && !id && <strong>Required · </strong>}JPEG, PNG or WebP · 5 MB
          · 25 MP max
        </small>
        {error && (
          <small className="photo-error" role="alert">
            {error}
          </small>
        )}
      </div>
    </div>
  );
}
