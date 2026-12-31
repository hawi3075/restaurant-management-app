import axios from 'axios';
import { BACKEND_URL } from './backend';

// Live production URL on Render unless EXPO_PUBLIC_API_URL overrides it
const API = axios.create({
  baseURL: `${BACKEND_URL}/api`,
  headers: {
    'Content-Type': 'application/json',
  },
});

export default API;
