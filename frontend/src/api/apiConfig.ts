const DEFAULT_DEPLOYED_API_URL = "https://gbv-hackathon-2026-wqi0.onrender.com";

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL?.trim() || DEFAULT_DEPLOYED_API_URL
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
  import.meta.env.VITE_SOCKET_URL?.trim() || API_BASE_URL
).replace(/\/+$/, "");
