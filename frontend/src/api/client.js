// One axios instance for every API call.
//  - base URL from .env (VITE_API_URL): "/api" in dev (Vite proxy), full URL in production
//  - adds the login token to every request
//  - on 401 (token expired) clears the login and sends the user to the login page
import axios from 'axios';

export const TOKEN_KEY = 'dcamc_token';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 30000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res.data, // every call returns the JSON body directly
  (err) => {
    const status = err.response?.status;
    const message = err.response?.data?.message || (err.code === 'ECONNABORTED' ? 'Server took too long to answer.' : err.message || 'Request failed');
    if (status === 401 && !err.config?.url?.includes('/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      window.location.href = '/login';
    }
    return Promise.reject(new Error(message));
  },
);
