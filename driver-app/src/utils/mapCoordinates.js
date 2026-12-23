export function normalizeMapCoordinates(coords) {
  if (coords?.lat == null || coords?.lng == null) return null;
  if (String(coords.lat).trim() === '' || String(coords.lng).trim() === '') return null;
  const lat = Number(coords.lat);
  const lng = Number(coords.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : null;
}
