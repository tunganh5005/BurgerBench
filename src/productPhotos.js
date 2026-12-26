export const photoTypes = ["image/jpeg", "image/png", "image/webp"];
export const maxPhotoBytes = 5 * 1024 * 1024;
export const originalProducts = [
  "single",
  "double",
  "triple",
  "quadra",
  "penta",
  "side-small",
  "side-large",
  "side-drink",
];

export function originalPhotoId(id) {
  return originalProducts.includes(id) ? "original-" + id : undefined;
}

// Resolve pre-photo snapshots without rewriting historical revisions.
export function withProductPhotos(state) {
  const missing = (x) =>
    x.type === "Product" && x.photoId === undefined && originalPhotoId(x.id);
  if (!state.catalog?.some(missing)) return state;
  return {
    ...state,
    catalog: state.catalog.map((x) =>
      missing(x) ? { ...x, photoId: originalPhotoId(x.id) } : x,
    ),
  };
}
