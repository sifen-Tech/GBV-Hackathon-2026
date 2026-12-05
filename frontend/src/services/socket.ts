import { io } from "socket.io-client";
import { SOCKET_BASE_URL } from "../api/apiConfig";
import { getAuthRole, getAuthToken, isTokenExpired } from "./auth";

const getValidToken = (candidate: string | null): string => {
  const token = candidate?.trim() || "";
  if (!token || isTokenExpired(token)) return "";
  return token;
};

const getSocketAuth = (): Record<string, string> => {
  const path = window.location.pathname;
  const authRole = getAuthRole();

  if (path.startsWith("/admin")) {
    const token =
      getValidToken(localStorage.getItem("adminToken")) ||
      (authRole === "admin" ? getValidToken(getAuthToken()) : "");
    return token ? { role: "admin", token } : {};
  }

  if (path.startsWith("/advisor")) {
    const token =
      getValidToken(localStorage.getItem("advisor_token")) ||
      (authRole === "advisor" ? getValidToken(getAuthToken()) : "");
    return token ? { role: "advisor", token } : {};
  }

  const token = getValidToken(getAuthToken());
  return token ? { token } : {};
};

const hasSocketCredentials = (): boolean => {
  const auth = getSocketAuth();
  return Boolean(auth.token || getAuthRole());
};

const socket = io(SOCKET_BASE_URL, {
  autoConnect: false,
  transports: ["websocket", "polling"],
  withCredentials: true,
  auth: (callback) => callback(getSocketAuth()),
});

export const connectSocket = () => {
  if (!hasSocketCredentials()) {
    disconnectSocket();
    return;
  }
  if (!socket.connected && !socket.active) {
    socket.connect();
  }
};

export function disconnectSocket(): void {
  if (socket.connected || socket.active) {
    socket.disconnect();
  }
}

export function reconnectSocket(): void {
  if (socket.connected || socket.active) {
    socket.disconnect();
  }
  if (hasSocketCredentials()) {
    socket.connect();
  }
}

socket.on("connect", () => {
  console.log("[Socket] Connected:", socket.id);
});

socket.on("disconnect", (reason) => {
  console.log("[Socket] Disconnected:", reason);
});

socket.on("connect_error", (error) => {
  console.error("[Socket] Connection error:", error.message);
  if (
    error.message === "Unauthorized" ||
    error.message === "Socket authentication required." ||
    error.message === "Socket authentication failed."
  ) {
    socket.disconnect();
  }
});

socket.on("user_advisor_error", (data) => {
  console.error("[Socket] User advisor error:", data);
});

export default socket;
