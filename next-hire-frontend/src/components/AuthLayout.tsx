import { Outlet, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { pageAfterSignIn } from "@/lib/signIn";

const AuthLayout = () => {
  const { isAuthenticated } = useAuth();
  const { search } = useLocation();

  if (isAuthenticated) return <Navigate to={pageAfterSignIn(search)} replace />;

  return (
    <div className="min-h-screen bg-surface">
      <Outlet />
    </div>
  );
};

export default AuthLayout;
