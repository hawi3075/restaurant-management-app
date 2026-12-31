// Delivery is centred on Hawassa. To move the app to another city, change
// CITY, PLACES and SEARCH_AREA here.
export const CITY = { name: 'Hawassa', latitude: 7.0499, longitude: 38.4756 };

// Well-known places, with their positions from OpenStreetMap
export const PLACES = [
  { name: 'Piazza', latitude: 7.0499034, longitude: 38.475647 },
  { name: 'Hawassa University', latitude: 7.0529428, longitude: 38.4995556 },
  { name: 'Hawassa Bus Station', latitude: 7.0418817, longitude: 38.4786723 },
  { name: 'Atote', latitude: 7.0378596, longitude: 38.4855183 },
  { name: 'Amora Gedel Park', latitude: 7.0458488, longitude: 38.4589019 },
  { name: 'Haile Resort', latitude: 7.0796319, longitude: 38.4792279 },
  { name: 'Hawassa Industrial Park', latitude: 7.0673591, longitude: 38.4978857 },
];
const SEARCH_AREA = '38.38,7.15,38.60,6.95'; // left, top, right, bottom

export const mapUrl = ({ latitude, longitude }) => `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

export const isLink = (text) => /^\s*(https?:\/\/|www\.|maps\.|goo\.gl)/i.test(text);

// Reads the position from a Google Maps link, or from "7.05, 38.47"
export const readMapLink = (text) => {
  let link = text.trim();
  try { link = decodeURIComponent(link); } catch { /* keep it as typed */ }
  const number = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const match = link.match(new RegExp(`!3d${number}!4d${number}`)) // The place itself
    || link.match(new RegExp(`[?&](?:q|query|ll|destination|daddr)=(?:loc:)?${number},[\\s+]*${number}`))
    || link.match(new RegExp(`@${number},${number}`)) // The middle of the screen
    || link.match(new RegExp(`^${number}\\s*,\\s*${number}$`));
  if (!match) return null;
  const [latitude, longitude] = [Number(match[1]), Number(match[2])];
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const place = link.match(/\/place\/([^/@]+)/)?.[1].replace(/\+/g, ' ');
  return { latitude, longitude, name: place && !/°|^-?\d/.test(place) ? place : '' };
};

const askOpenStreetMap = async (path, params) => {
  const query = new URLSearchParams({ format: 'jsonv2', 'accept-language': 'en', ...params });
  const response = await fetch(`https://nominatim.openstreetmap.org/${path}?${query}`);
  if (!response.ok) throw new Error('Map search failed');
  return response.json();
};

const shortName = (place) => place.name || place.display_name.split(',').slice(0, 2).join(',');

export const searchPlaces = async (text) => {
  const found = await askOpenStreetMap('search', { q: text, limit: 5, viewbox: SEARCH_AREA, bounded: 1 });
  return found.map((place) => ({
    id: String(place.place_id),
    name: shortName(place),
    detail: place.display_name.split(',').slice(1, 4).join(',').trim(),
    latitude: Number(place.lat),
    longitude: Number(place.lon),
  }));
};

export const nameOfPosition = async ({ latitude, longitude }) => {
  const place = await askOpenStreetMap('reverse', { lat: latitude, lon: longitude, zoom: 18 });
  return place.display_name ? shortName(place) : '';
};
