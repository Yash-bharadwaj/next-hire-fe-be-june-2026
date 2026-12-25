import { StatCardGrid } from "@/components/shared/StatCard";
import { toDayValue, parseDay } from "@/lib/format";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { EmptyState } from "@/components/shared/States";
import { ExportMenu } from "@/components/shared/ExportMenu";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataGrid } from "@/components/ui/data-grid";
import { RefreshCw, Activity, Users, TrendingUp, BarChart3, FileText } from "lucide-react";
import { format } from "date-fns";

interface UserTransaction {
  id: string;
  name: string;
  email: string;
  role: string;
  organizationalRole: string;
  userSince: string;
  lastLoggedIn: string;
  numberOfLogins: number;
  averageSessionDuration: string;
  numberOfJobsAdded: number;
  numberOfJobsChanged: number;
  numberOfCandidatesAdded: number;
  numberOfCandidatesChanged: number;
  numberOfSubmissionsCreated: number;
  numberOfSubmissionsChanged: number;
  numberOfInterviewsCreated: number;
  numberOfTasksCreated: number;
  numberOfTasksCompleted: number;
  numberOfPlacementsCreated: number;
  numberOfPlacementsCompleted: number;
  numberOfEmailsSent: number;
  numberOfTextsSent: number;
  numberOfPhoneCalls: number;
  numberOfAIAgentCalls: number;
  searchScreenUsage: number;
  numberOfTicketsCreated: number;
  numberOfTimeSheetsCreated: number;
  settingsPageUsage: number;
  status: "active" | "inactive";
}

interface ColumnDefinition {
  field: string;
  headerName: string;
  width: number;
  category:
    | "basic"
    | "login"
    | "jobs"
    | "candidates"
    | "submissions"
    | "interviews"
    | "tasks"
    | "placements"
    | "communication"
    | "other";
  /** For anything other than the plain value. */
  renderCell?: (row: UserTransaction) => React.ReactNode;
}

const EXPORT_COLUMNS = [
  { header: "Name", accessor: (row: UserTransaction) => row.name },
  { header: "Email", accessor: (row: UserTransaction) => row.email },
  { header: "Role", accessor: (row: UserTransaction) => row.role },
  { header: "Organizational Role", accessor: (row: UserTransaction) => row.organizationalRole },
  { header: "User Since", accessor: (row: UserTransaction) => row.userSince },
  { header: "Last Logged In", accessor: (row: UserTransaction) => row.lastLoggedIn },
  { header: "Number of Logins", accessor: (row: UserTransaction) => row.numberOfLogins },
  { header: "Average Session Duration", accessor: (row: UserTransaction) => row.averageSessionDuration },
  { header: "Jobs Added", accessor: (row: UserTransaction) => row.numberOfJobsAdded },
  { header: "Jobs Changed", accessor: (row: UserTransaction) => row.numberOfJobsChanged },
  { header: "Candidates Added", accessor: (row: UserTransaction) => row.numberOfCandidatesAdded },
  { header: "Candidates Changed", accessor: (row: UserTransaction) => row.numberOfCandidatesChanged },
  { header: "Submissions Created", accessor: (row: UserTransaction) => row.numberOfSubmissionsCreated },
  { header: "Submissions Changed", accessor: (row: UserTransaction) => row.numberOfSubmissionsChanged },
  { header: "Interviews Created", accessor: (row: UserTransaction) => row.numberOfInterviewsCreated },
  { header: "Tasks Created", accessor: (row: UserTransaction) => row.numberOfTasksCreated },
  { header: "Tasks Completed", accessor: (row: UserTransaction) => row.numberOfTasksCompleted },
  { header: "Placements Created", accessor: (row: UserTransaction) => row.numberOfPlacementsCreated },
  { header: "Placements Completed", accessor: (row: UserTransaction) => row.numberOfPlacementsCompleted },
  { header: "Emails Sent", accessor: (row: UserTransaction) => row.numberOfEmailsSent },
  { header: "Texts Sent", accessor: (row: UserTransaction) => row.numberOfTextsSent },
  { header: "Phone Calls", accessor: (row: UserTransaction) => row.numberOfPhoneCalls },
  { header: "AI Agent Calls", accessor: (row: UserTransaction) => row.numberOfAIAgentCalls },
  { header: "Search Screen Usage", accessor: (row: UserTransaction) => row.searchScreenUsage },
  { header: "Tickets Created", accessor: (row: UserTransaction) => row.numberOfTicketsCreated },
  { header: "Time Sheets Created", accessor: (row: UserTransaction) => row.numberOfTimeSheetsCreated },
  { header: "Settings Page Usage", accessor: (row: UserTransaction) => row.settingsPageUsage },
  { header: "Status", accessor: (row: UserTransaction) => row.status },
];

const ApplicationUsageReport = () => {
  const navigate = useNavigate();
  const [startDate, setStartDate] = useState<Date>();
  const [endDate, setEndDate] = useState<Date>();
  const [reportData, setReportData] = useState<UserTransaction[]>([]);

  // Mock data for demonstration
  const mockData: UserTransaction[] = [
    {
      id: "1",
      name: "John Smith",
      email: "john.smith@company.com",
      role: "Recruiter",
      organizationalRole: "Senior Recruiter",
      userSince: "2024-03-15",
      lastLoggedIn: "2025-01-14T10:30:00Z",
      numberOfLogins: 342,
      averageSessionDuration: "2h 15m",
      numberOfJobsAdded: 28,
      numberOfJobsChanged: 145,
      numberOfCandidatesAdded: 67,
      numberOfCandidatesChanged: 234,
      numberOfSubmissionsCreated: 89,
      numberOfSubmissionsChanged: 156,
      numberOfInterviewsCreated: 43,
      numberOfTasksCreated: 78,
      numberOfTasksCompleted: 65,
      numberOfPlacementsCreated: 12,
      numberOfPlacementsCompleted: 8,
      numberOfEmailsSent: 456,
      numberOfTextsSent: 89,
      numberOfPhoneCalls: 123,
      numberOfAIAgentCalls: 34,
      searchScreenUsage: 567,
      numberOfTicketsCreated: 8,
      numberOfTimeSheetsCreated: 24,
      settingsPageUsage: 15,
      status: "active",
    },
    {
      id: "2",
      name: "Sarah Johnson",
      email: "sarah.johnson@company.com",
      role: "HR Manager",
      organizationalRole: "Regional HR Manager",
      userSince: "2024-01-10",
      lastLoggedIn: "2025-01-14T09:15:00Z",
      numberOfLogins: 289,
      averageSessionDuration: "1h 45m",
      numberOfJobsAdded: 15,
      numberOfJobsChanged: 98,
      numberOfCandidatesAdded: 34,
      numberOfCandidatesChanged: 178,
      numberOfSubmissionsCreated: 56,
      numberOfSubmissionsChanged: 89,
      numberOfInterviewsCreated: 32,
      numberOfTasksCreated: 45,
      numberOfTasksCompleted: 38,
      numberOfPlacementsCreated: 9,
      numberOfPlacementsCompleted: 7,
      numberOfEmailsSent: 345,
      numberOfTextsSent: 45,
      numberOfPhoneCalls: 87,
      numberOfAIAgentCalls: 23,
      searchScreenUsage: 423,
      numberOfTicketsCreated: 12,
      numberOfTimeSheetsCreated: 18,
      settingsPageUsage: 28,
      status: "active",
    },
    {
      id: "3",
      name: "Mike Davis",
      email: "mike.davis@company.com",
      role: "Senior Recruiter",
      organizationalRole: "Lead Technical Recruiter",
      userSince: "2024-05-20",
      lastLoggedIn: "2025-01-13T16:45:00Z",
      numberOfLogins: 198,
      averageSessionDuration: "3h 12m",
      numberOfJobsAdded: 22,
      numberOfJobsChanged: 87,
      numberOfCandidatesAdded: 45,
      numberOfCandidatesChanged: 167,
      numberOfSubmissionsCreated: 72,
      numberOfSubmissionsChanged: 123,
      numberOfInterviewsCreated: 38,
      numberOfTasksCreated: 56,
      numberOfTasksCompleted: 48,
      numberOfPlacementsCreated: 8,
      numberOfPlacementsCompleted: 6,
      numberOfEmailsSent: 289,
      numberOfTextsSent: 67,
      numberOfPhoneCalls: 145,
      numberOfAIAgentCalls: 45,
      searchScreenUsage: 678,
      numberOfTicketsCreated: 5,
      numberOfTimeSheetsCreated: 16,
      settingsPageUsage: 12,
      status: "active",
    },
    {
      id: "4",
      name: "Emily Chen",
      email: "emily.chen@company.com",
      role: "Coordinator",
      organizationalRole: "Operations Coordinator",
      userSince: "2024-08-01",
      lastLoggedIn: "2025-01-12T14:20:00Z",
      numberOfLogins: 156,
      averageSessionDuration: "1h 30m",
      numberOfJobsAdded: 8,
      numberOfJobsChanged: 52,
      numberOfCandidatesAdded: 23,
      numberOfCandidatesChanged: 89,
      numberOfSubmissionsCreated: 34,
      numberOfSubmissionsChanged: 67,
      numberOfInterviewsCreated: 18,
      numberOfTasksCreated: 89,
      numberOfTasksCompleted: 78,
      numberOfPlacementsCreated: 4,
      numberOfPlacementsCompleted: 3,
      numberOfEmailsSent: 178,
      numberOfTextsSent: 23,
      numberOfPhoneCalls: 45,
      numberOfAIAgentCalls: 12,
      searchScreenUsage: 234,
      numberOfTicketsCreated: 15,
      numberOfTimeSheetsCreated: 45,
      settingsPageUsage: 8,
      status: "inactive",
    },
    {
      id: "5",
      name: "David Wilson",
      email: "david.wilson@company.com",
      role: "Director",
      organizationalRole: "Director of Talent Acquisition",
      userSince: "2023-11-15",
      lastLoggedIn: "2025-01-14T11:00:00Z",
      numberOfLogins: 456,
      averageSessionDuration: "1h 15m",
      numberOfJobsAdded: 45,
      numberOfJobsChanged: 234,
      numberOfCandidatesAdded: 89,
      numberOfCandidatesChanged: 345,
      numberOfSubmissionsCreated: 123,
      numberOfSubmissionsChanged: 234,
      numberOfInterviewsCreated: 67,
      numberOfTasksCreated: 134,
      numberOfTasksCompleted: 112,
      numberOfPlacementsCreated: 23,
      numberOfPlacementsCompleted: 18,
      numberOfEmailsSent: 678,
      numberOfTextsSent: 145,
      numberOfPhoneCalls: 234,
      numberOfAIAgentCalls: 67,
      searchScreenUsage: 890,
      numberOfTicketsCreated: 23,
      numberOfTimeSheetsCreated: 34,
      settingsPageUsage: 45,
      status: "active",
    },
  ];

  const handleRunReport = () => {
    if (!startDate || !endDate) return;

    setReportData(mockData);
  };

  const allColumns: ColumnDefinition[] = [
    {
      field: "name",
      headerName: "User Name",
      width: 200,
      category: "basic",
      renderCell: (row) => (
        <div>
          <div className="font-medium text-sm">{row?.name}</div>
          <div className="text-xs text-muted-foreground">{row?.email}</div>
        </div>
      ),
    },
    {
      field: "role",
      headerName: "User Role",
      width: 120,
      category: "basic",
    },
    {
      field: "organizationalRole",
      headerName: "Organizational Role",
      width: 150,
      category: "basic",
    },
    {
      field: "userSince",
      headerName: "User Since",
      width: 120,
      category: "basic",
      renderCell: (row) => <span className="text-sm">{format(new Date(row.userSince), "MMM dd, yyyy")}</span>,
    },
    {
      field: "lastLoggedIn",
      headerName: "Last Logged In",
      width: 140,
      category: "login",
      renderCell: (row) => <span className="text-sm">{format(new Date(row.lastLoggedIn), "MMM dd HH:mm")}</span>,
    },
    {
      field: "numberOfLogins",
      headerName: "Logins",
      width: 80,
      category: "login",
      renderCell: (row) => <span className="text-sm font-semibold">{row.numberOfLogins.toLocaleString()}</span>,
    },
    {
      field: "averageSessionDuration",
      headerName: "Avg Session",
      width: 100,
      category: "login",
    },
    {
      field: "numberOfJobsAdded",
      headerName: "Jobs Added",
      width: 90,
      category: "jobs",
    },
    {
      field: "numberOfJobsChanged",
      headerName: "Jobs Changed",
      width: 100,
      category: "jobs",
    },
    {
      field: "numberOfCandidatesAdded",
      headerName: "Candidates Added",
      width: 120,
      category: "candidates",
    },
    {
      field: "numberOfCandidatesChanged",
      headerName: "Candidates Changed",
      width: 130,
      category: "candidates",
    },
    {
      field: "numberOfSubmissionsCreated",
      headerName: "Submissions Created",
      width: 130,
      category: "submissions",
    },
    {
      field: "numberOfSubmissionsChanged",
      headerName: "Submissions Changed",
      width: 130,
      category: "submissions",
    },
    {
      field: "numberOfInterviewsCreated",
      headerName: "Interviews",
      width: 90,
      category: "interviews",
    },
    {
      field: "numberOfTasksCreated",
      headerName: "Tasks Created",
      width: 100,
      category: "tasks",
    },
    {
      field: "numberOfTasksCompleted",
      headerName: "Tasks Completed",
      width: 110,
      category: "tasks",
    },
    {
      field: "numberOfPlacementsCreated",
      headerName: "Placements Created",
      width: 120,
      category: "placements",
    },
    {
      field: "numberOfPlacementsCompleted",
      headerName: "Placements Completed",
      width: 130,
      category: "placements",
    },
    {
      field: "numberOfEmailsSent",
      headerName: "Emails Sent",
      width: 90,
      category: "communication",
    },
    {
      field: "numberOfTextsSent",
      headerName: "Texts Sent",
      width: 90,
      category: "communication",
    },
    {
      field: "numberOfPhoneCalls",
      headerName: "Phone Calls",
      width: 90,
      category: "communication",
    },
    {
      field: "numberOfAIAgentCalls",
      headerName: "AI Agent Calls",
      width: 100,
      category: "communication",
    },
    {
      field: "searchScreenUsage",
      headerName: "Search Usage",
      width: 100,
      category: "other",
    },
    {
      field: "numberOfTicketsCreated",
      headerName: "Tickets",
      width: 80,
      category: "other",
    },
    {
      field: "numberOfTimeSheetsCreated",
      headerName: "Time Sheets",
      width: 90,
      category: "other",
    },
    {
      field: "settingsPageUsage",
      headerName: "Settings Usage",
      width: 100,
      category: "other",
    },
    {
      field: "status",
      headerName: "Status",
      width: 80,
      category: "basic",
      renderCell: (row) => <StatusBadge kind="user" value={row.status} />,
    },
  ];

  // Filter columns based on visibility

  // Group columns by category for better organization
  const totalLogins = reportData.reduce((sum, user) => sum + user.numberOfLogins, 0);
  const activeUsers = reportData.filter((user) => user.status === "active").length;
  const totalSubmissions = reportData.reduce((sum, user) => sum + user.numberOfSubmissionsCreated, 0);

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Application Usage Monitor"
        description="Track user transactions and application usage patterns"
      />

      {/* Date Range Selection */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="size-5" />
            Report Parameters
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row gap-4 items-end">
            <Field label="Start Date" className="w-60">
              <DatePicker
                value={startDate ? toDayValue(startDate) : ""}
                onChange={(value) => setStartDate(parseDay(value))}
              />
            </Field>

            <Field label="End Date" className="w-60">
              <DatePicker
                value={endDate ? toDayValue(endDate) : ""}
                onChange={(value) => setEndDate(parseDay(value))}
              />
            </Field>

            <Button onClick={handleRunReport} disabled={!startDate || !endDate}>
              <BarChart3 />
              Run Report
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Summary Statistics */}
      {reportData.length > 0 && (
        <StatCardGrid
          cards={[
            { title: "Total Users", value: reportData.length, icon: Users, tone: "blue" },
            { title: "Active Users", value: activeUsers, icon: Activity, tone: "green" },
            { title: "Total Logins", value: totalLogins.toLocaleString(), icon: TrendingUp, tone: "purple" },
            { title: "Total Submissions", value: totalSubmissions.toLocaleString(), icon: FileText, tone: "orange" },
          ]}
        />
      )}

      {/* Report Actions */}
      {reportData.length > 0 && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 sm:gap-3">
          <div>
            <h2 className="text-base font-semibold">Usage Report Results</h2>
            <p className="text-sm text-muted-foreground">{reportData.length} total users</p>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 w-full sm:w-auto">
            <ExportMenu
              name="Application usage"
              fileName="application-usage"
              columns={EXPORT_COLUMNS}
              fetchRows={() => reportData}
            />

            <Button onClick={handleRunReport} disabled={!startDate || !endDate}>
              <RefreshCw />
              Refresh
            </Button>
          </div>
        </div>
      )}

      {/* Report Results */}
      {reportData.length > 0 && (
        <Card className="border-border shadow-sm overflow-hidden">
          <CardContent className="p-0">
            <DataGrid
              rows={reportData}
              columns={allColumns}
              onRowClick={(row) => navigate(`/dashboard/users/${row.id}`)}
            />
          </CardContent>
        </Card>
      )}

      {/* No Data State */}
      {reportData.length === 0 && startDate && endDate && (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={Activity}
              title="No activity found"
              description="No user transactions found for the selected date range."
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default ApplicationUsageReport;
