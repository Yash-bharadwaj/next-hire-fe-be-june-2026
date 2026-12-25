import { useEffect, useRef } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { ErrorState } from "@/components/shared/States";
import { useAuth } from "@/contexts/AuthContext";
import { AppLoader } from "@/components/ui/spinner";
import { signInUrl } from "@/lib/signIn";

/** Asks people to sign in first. Which pages they may then open is up to PageAccess. */
export const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, isLoading, token } = useAuth();
  const { pathname, search, hash } = useLocation();
  // Whoever signs in after someone signed out here shouldn't land on that person's page.
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (isAuthenticated) wasSignedIn.current = true;
  }, [isAuthenticated]);

  if (isLoading) return <AppLoader />;
  if (isAuthenticated) return <>{children}</>;
  if (!token) {
    return <Navigate to={wasSignedIn.current ? "/auth/login" : signInUrl(pathname + search + hash)} replace />;
  }
  // Signed in, but the server couldn't say who this is.
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface">
      <ErrorState
        title="Couldn't reach the server"
        message="You are still signed in. Try again in a moment."
        onRetry={() => window.location.reload()}
      />
    </div>
  );
};
