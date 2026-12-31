// Defaults to the live Render backend; set EXPO_PUBLIC_API_URL in frontend/.env to use a local one
export const BACKEND_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://restaurant-management-app-wqmp.onrender.com').replace(/\/$/, '');

// Uploaded dish photos arrive as links relative to the backend
export const resolveImage = (uri) => (uri && uri.startsWith('/') ? `${BACKEND_URL}${uri}` : uri);
