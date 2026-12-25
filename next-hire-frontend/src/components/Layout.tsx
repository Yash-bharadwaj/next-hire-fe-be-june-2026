import { Outlet } from "react-router-dom";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { TopNavbar } from "@/components/TopNavbar";
import { PageBoundary } from "@/components/PageBoundary";

const Layout = () => {
  return (
    <SidebarProvider>
      <div className="min-h-screen w-full bg-gradient-to-br from-green-50 via-white to-green-50/50">
        <div className="flex w-full">
          <AppSidebar />
          <main className="flex-1 flex flex-col min-w-0">
            <div className="flex items-center gap-2 p-2 border-b header-gradient">
              <SidebarTrigger className="h-6 w-6" />
              <TopNavbar />
            </div>
            <div className="flex-1 p-4 md:p-6 min-w-0">
              <PageBoundary>
                <Outlet />
              </PageBoundary>
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default Layout;
