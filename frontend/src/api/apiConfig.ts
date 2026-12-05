const DEFAULT_API_BASE_URL = import.meta.env.DEV
  ? "http://localhost:5000"
  : "https://backend-tncs.onrender.com";

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, "");

const apiUrl = new URL(API_BASE_URL);
const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(
  apiUrl.hostname,
);
if (import.meta.env.PROD && apiUrl.protocol !== "https:" && !isLoopback) {
  throw new Error("Production API URLs must use HTTPS.");
}

export const API_ROOT = `${API_BASE_URL}/api`;

export const SOCKET_BASE_URL = (
  import.meta.env.VITE_SOCKET_URL || API_BASE_URL
).replace(/\/+$/, "");
