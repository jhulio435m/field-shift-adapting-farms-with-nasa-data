import L from 'leaflet';

/** Inline SVG keeps parcel markers sharp and independent of external assets. */
export function parcelMarkerIcon(selected: boolean): L.DivIcon {
  const fill = selected ? '#a3e635' : '#fafafa';
  return L.divIcon({
    className: 'parcel-location-marker',
    iconSize: [28, 36],
    iconAnchor: [14, 35],
    tooltipAnchor: [0, -34],
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 28 36" fill="none" aria-hidden="true"><path d="M14 34s12-12.5 12-21a12 12 0 1 0-24 0c0 8.5 12 21 12 21Z" fill="${fill}" stroke="#18181b" stroke-width="2" stroke-linejoin="round"/><circle cx="14" cy="13" r="4" fill="#18181b"/></svg>`,
  });
}
