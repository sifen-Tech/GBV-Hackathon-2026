import { Navigate, Outlet } from "react-router-dom";
import {
  clearAuthStorage,
  getAuthRole,
  getAuthToken,
  isTokenExpired,
  type AccountRole,
} from "../../services/auth";

interface RoleProtectedRouteProps {
  allowedRoles: AccountRole[];
}

export default function RoleProtectedRoute({
  allowedRoles,
}: RoleProtectedRouteProps) {
  const token = getAuthToken();
  const role = getAuthRole();

  if (token && isTokenExpired(token)) {
    clearAuthStorage();
    return <Navigate to="/login" replace />;
  }

  if (!token || !role || !allowedRoles.includes(role)) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
