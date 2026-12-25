import { Outlet } from "react-router-dom";
import { PageBoundary } from "@/components/PageBoundary";

/** Around the job pages that people can open without signing in. */
const PublicLayout = () => (
  <div className="min-h-screen bg-gradient-to-br from-green-50 via-white to-green-50/50">
    <main className="mx-auto max-w-7xl px-4 py-8">
      <PageBoundary>
        <Outlet />
      </PageBoundary>
    </main>
  </div>
);

export default PublicLayout;
