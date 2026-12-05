import RoleProtectedRoute from "../auth/RoleProtectedRoute";

export default function AdminProtectedRoute() {
  return <RoleProtectedRoute allowedRoles={["admin"]} />;
}
