import { editLink } from "@/lib/editLink";
import { AppLoader } from "@/components/ui/spinner";
import { CutTextTooltip } from "@/components/shared/CutTextTooltip";
import { useEffect } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TOOLTIP_DELAY_MS, TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Route,
  Navigate,
  createRoutesFromElements,
  useLocation,
  useRoutes,
  useParams,
} from "react-router-dom";
import { queryClient } from "@/lib/queryClient";
import { AuthProvider } from "@/contexts/AuthContext";
import { ConfirmProvider } from "@/hooks/use-confirm";
import { useAccess } from "@/hooks/useAccess";
import { PageAccess } from "@/components/PageAccess";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { SamplePage } from "@/components/shared/SamplePage";
import AuthLayout from "./components/AuthLayout";
import PublicLayout from "./components/PublicLayout";
import { PageBoundary } from "@/components/PageBoundary";
import { preloadPage, usePreloadPages } from "@/hooks/usePreloadPages";
import { lazyPage } from "@/lib/lazyPage";

/** Jobs had a page of their own for editing. Its address still works. */
const EditJob = () => {
  const { id } = useParams();
  return <Navigate to={editLink(`/dashboard/jobs/${id}`)} state={useLocation().state} replace />;
};

const Preview = import.meta.env.DEV ? lazyPage(() => import("./pages/Preview")) : null;
const Layout = lazyPage(() => import("./components/Layout"));
const Home = lazyPage(() => import("./pages/Home"));
const Dashboards = lazyPage(() => import("./pages/Dashboards"));
const Jobs = lazyPage(() => import("./pages/Jobs"));
const JobDetail = lazyPage(() => import("./pages/JobDetail"));
const AddNewJob = lazyPage(() => import("./pages/AddNewJob"));
const Submissions = lazyPage(() => import("./pages/Submissions"));
const SubmissionDetail = lazyPage(() => import("./pages/SubmissionDetail"));
const Candidates = lazyPage(() => import("./pages/Candidates"));
const CandidateDetail = lazyPage(() => import("./pages/CandidateDetail"));
const UserDetail = lazyPage(() => import("./pages/UserDetail"));
const SourcingPipeline = lazyPage(() => import("./pages/SourcingPipeline"));
const Placements = lazyPage(() => import("./pages/Placements"));
const PlacementDetail = lazyPage(() => import("./pages/PlacementDetail"));
const InterviewDetail = lazyPage(() => import("./pages/InterviewDetail"));
const Interviews = lazyPage(() => import("./pages/Interviews"));
const Onboarding = lazyPage(() => import("./pages/Onboarding"));
const BusinessPartners = lazyPage(() => import("./pages/BusinessPartners"));
const BusinessPartnerDetail = lazyPage(() => import("./pages/BusinessPartnerDetail"));
const Reports = lazyPage(() => import("./pages/Reports"));
const Tickets = lazyPage(() => import("./pages/Tickets"));
const TicketDetail = lazyPage(() => import("./pages/TicketDetail"));
const OpenRecord = lazyPage(() => import("./pages/OpenRecord"));
const AdvancedSearch = lazyPage(() => import("./pages/AdvancedSearch"));
const SearchJobs = lazyPage(() => import("./pages/SearchJobs"));
const TaskPlanner = lazyPage(() => import("./pages/TaskPlanner"));
const EmailCenter = lazyPage(() => import("./pages/EmailCenter"));
const Settings = lazyPage(() => import("./pages/Settings"));
const AccountManagement = lazyPage(() => import("./pages/AccountManagement"));
const AcceptInvitation = lazyPage(() => import("./pages/AcceptInvitation"));
const SetUp = lazyPage(() => import("./pages/SetUp"));
const Docs = lazyPage(() => import("./pages/Docs"));
const OrgHierarchy = lazyPage(() => import("./pages/OrgHierarchy"));
const CommunicationManager = lazyPage(() => import("./pages/CommunicationManager"));
const Login = lazyPage(() => import("./pages/Login"));
const Signup = lazyPage(() => import("./pages/Signup"));
const Welcome = lazyPage(() => import("./pages/Welcome"));
const VerifyOTP = lazyPage(() => import("./pages/VerifyOTP"));
const ForgotPassword = lazyPage(() => import("./pages/ForgotPassword"));
const ResetPassword = lazyPage(() => import("./pages/ResetPassword"));
const ConnectGoogle = lazyPage(() => import("./pages/ConnectGoogle"));
const StopEmails = lazyPage(() => import("./pages/StopEmails"));
const NotFound = lazyPage(() => import("./pages/NotFound"));
const MyProfile = lazyPage(() => import("./pages/MyProfile"));
const JobSearch = lazyPage(() => import("./pages/JobSearch"));
const MyRelationships = lazyPage(() => import("./pages/MyRelationships"));
const SignupCandidate = lazyPage(() => import("./pages/SignupCandidate"));
const SignupVendor = lazyPage(() => import("./pages/SignupVendor"));
const JobDetailNew = lazyPage(() => import("./pages/JobDetailNew"));
const JobApplication = lazyPage(() => import("./pages/JobApplication"));
const VendorJobs = lazyPage(() => import("./pages/VendorJobs"));
const VendorCandidates = lazyPage(() => import("./pages/VendorCandidates"));

/** The team works on a job; everyone else reads what is published about it. */
const JobPage = () => {
  const { id } = useParams();
  const { may } = useAccess();
  return may("job.list") ? <JobDetail /> : <Navigate to={`/job/${id}`} replace />;
};

const routes = createRoutesFromElements(
  <>
    {/* Authentication Routes */}
    <Route path="/auth" element={<AuthLayout />}>
      <Route path="login" element={<Login />} />
      <Route path="signup" element={<Signup />} />
      <Route path="signup-candidate" element={<SignupCandidate />} />
      <Route path="signup-vendor" element={<SignupVendor />} />
      <Route path="verify-otp" element={<VerifyOTP />} />
    </Route>

    {/* The last step of a new company */}
    <Route
      path="/welcome"
      element={
        <ProtectedRoute>
          <Welcome />
        </ProtectedRoute>
      }
    />

    {/* Forgot/Reset Password Routes */}
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route path="/accept-invitation" element={<AcceptInvitation />} />
    <Route path="/set-up" element={<SetUp />} />
    <Route path="/stop-emails/:token" element={<StopEmails />} />

    {/* How to use and test the app. The other addresses are from before, for old links */}
    {["/docs", "/testing", "/testing/settings"].map((path) => (
      <Route
        key={path}
        path={path}
        element={
          <ProtectedRoute>
            <Docs />
          </ProtectedRoute>
        }
      />
    ))}

    {/* Open to everyone: jobs */}
    <Route element={<PublicLayout />}>
      <Route path="/jobs" element={<JobSearch />} />
      <Route path="/job/:id" element={<JobDetailNew />} />
      <Route
        path="/job/:id/apply"
        element={
          <ProtectedRoute>
            <PageAccess>
              <JobApplication />
            </PageAccess>
          </ProtectedRoute>
        }
      />
    </Route>

    {/* Redirect root to login */}
    <Route path="/" element={<Navigate to="/auth/login" replace />} />

    {/* Dashboard Routes - Protected */}
    <Route
      path="/dashboard"
      element={
        <ProtectedRoute>
          <Layout />
        </ProtectedRoute>
      }
    >
      {/* Who may open which page is listed in config/pages. */}
      <Route element={<PageAccess />}>
        <Route index element={<Home />} />
        <Route path="dashboards" element={<Dashboards />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="jobs/new" element={<AddNewJob />} />
        <Route path="jobs/:id/edit" element={<EditJob />} />
        <Route path="candidates" element={<Candidates />} />
        <Route path="candidates/:id" element={<CandidateDetail />} />
        <Route path="business-partners" element={<BusinessPartners />} />
        <Route path="business-partners/:id" element={<BusinessPartnerDetail />} />
        <Route path="search" element={<AdvancedSearch />} />
        <Route path="search-jobs" element={<SearchJobs />} />
        <Route path="advanced-search" element={<AdvancedSearch />} />
        <Route path="users/:id" element={<UserDetail />} />
        <Route path="reports" element={<Reports />} />
        <Route
          path="sourcing-pipeline"
          element={
            <SamplePage>
              <SourcingPipeline />
            </SamplePage>
          }
        />
        <Route path="calendar" element={<TaskPlanner />} />
        <Route path="emails" element={<EmailCenter />} />
        <Route path="settings" element={<Settings />} />
        <Route path="org-hierarchy" element={<OrgHierarchy />} />
        <Route path="communication-manager" element={<CommunicationManager />} />
        <Route path="jobs/:id" element={<JobPage />} />
        <Route path="submissions" element={<Submissions />} />
        <Route path="submissions/:id" element={<SubmissionDetail />} />
        <Route path="interviews" element={<Interviews />} />
        <Route path="placements" element={<Placements />} />
        <Route path="placements/:id" element={<PlacementDetail />} />
        <Route path="interviews/:id" element={<InterviewDetail />} />
        <Route path="onboarding" element={<Onboarding />} />
        <Route path="tickets" element={<Tickets />} />
        <Route path="tickets/:id" element={<TicketDetail />} />
        <Route path="open/:module/:id" element={<OpenRecord />} />
        <Route path="connect/google" element={<ConnectGoogle />} />
        <Route path="account" element={<AccountManagement />} />
        {/* Candidate/Vendor Routes */}
        <Route path="profile" element={<MyProfile />} />
        <Route path="my-jobs" element={<Navigate to="/dashboard/my-submissions" replace />} />
        <Route path="job-search" element={<JobSearch />} />
        <Route path="job-marketplace" element={<Navigate to="/dashboard/job-search" replace />} />
        <Route path="my-submissions" element={<Submissions />} />
        <Route path="my-placements" element={<Placements />} />
        <Route
          path="my-relationships"
          element={
            <SamplePage>
              <MyRelationships />
            </SamplePage>
          }
        />
        <Route path="vendor/jobs" element={<VendorJobs />} />
        <Route path="vendor/candidates" element={<VendorCandidates />} />
        <Route path="vendor/submissions" element={<Submissions />} />
      </Route>
    </Route>

    {/* Every shared element on one page, only while developing */}
    {Preview && <Route path="/preview" element={<Preview />} />}

    <Route path="*" element={<NotFound />} />
  </>,
);

// Fetch the first page and its layout together, not one after the other.
preloadPage(routes, window.location.pathname);

const AppRoutes = () => {
  usePreloadPages(routes);
  const { pathname, search, hash } = useLocation();
  const signingIn = pathname.startsWith("/auth/");
  useEffect(() => {
    // Get the dashboard ready while the person types their details.
    if (signingIn) preloadPage(routes, "/dashboard");
  }, [signingIn]);
  const page = useRoutes(routes);
  // The web server adds a slash when a page is opened directly. Menus know the address without it.
  const plainPath = pathname.replace(/\/+$/, "");
  if (plainPath && plainPath !== pathname) return <Navigate to={{ pathname: plainPath, search, hash }} replace />;
  return (
    <PageBoundary keep fallback={<AppLoader />}>
      {page}
    </PageBoundary>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
      <Toaster />
      <CutTextTooltip />
      <ConfirmProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ConfirmProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
