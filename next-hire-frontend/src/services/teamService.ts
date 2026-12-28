import { apiClient } from "@/lib/api";

export interface Named {
  id: string;
  name: string;
}

export type MemberStatus = "invited" | "active" | "deactivated";

/** Someone in the team. */
export interface Member {
  id: string;
  name: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  phone: string | null;
  job_title: string | null;
  profile_image_url: string | null;
  role: Named | null;
  department: Named | null;
  manager: Named | null;
  /** How many people are above them. 0: they report to nobody. Null once they have left. */
  level: number | null;
  /** How many report to them directly, and how many are below them in all. */
  reports: number;
  team_size: number;
  status: MemberStatus;
  last_login_at: string | null;
  invite_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

/** What someone still has to do. */
export interface OpenWork {
  jobs: number;
  /** Confidential jobs that this person can't pass on. */
  hidden_jobs: number;
  clients: number;
  tasks: number;
  placements: number;
  /** Events that are on. They stop when their owner leaves. */
  events: number;
  event_names?: string[];
  /** Whether the lists show the same records, so that the numbers can lead there. */
  may_open?: boolean;
  interviews: { id: string; scheduled_at: string; job: string | null; candidate: string | null }[];
}

export interface TeamChange {
  id: string;
  /** The field that changed, such as "manager", or what happened, such as "invited". */
  kind: string;
  /** Empty when they did it themselves. */
  actor_name: string | null;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
}

export interface PersonDetails {
  person: Member;
  /** Only for whoever leads or manages this person. */
  open_work?: OpenWork;
  history?: TeamChange[];
}

/** What can be changed about someone. What is left out stays as it is, null empties it. */
export interface PersonEdit {
  first_name?: string;
  last_name?: string | null;
  job_title?: string | null;
  phone?: string | null;
  role_id?: string;
  department_id?: string | null;
  manager_id?: string | null;
  /** When they were last changed as far as this page knows, so that nobody else's change gets lost. */
  updated_at?: string;
}

export interface Invitation {
  id: string;
  email: string;
  /** Opens the account. Shown once, to whoever sent the invitation. */
  link: string;
  /** Whether the email went out. */
  sent: boolean;
}

export interface Leaving {
  reports_to: string | null;
  work_to: string | null;
  with_placements: boolean;
}

/** One line of a file with people. */
export interface ImportRow {
  first_name: string;
  last_name?: string;
  email: string;
  job_title?: string;
  phone?: string;
  role?: string;
  department?: string;
  manager_email?: string;
}

export interface ImportReport {
  /** By line, counted from 0. With any of these nobody was added. */
  problems: { row: number; message: string }[];
  added: number;
  new_departments: string[];
}

export interface Department {
  id: string;
  name: string;
  parent_id: string | null;
  head: Named | null;
  people: number;
}

export interface DepartmentEdit {
  name: string;
  parent_id: string | null;
  head_id: string | null;
}

export type Reach = "own" | "team" | "all";

export interface TeamRole {
  id: string;
  name: string;
  description: string | null;
  reach: Reach;
  /** Given to everyone who is added without another one. */
  is_default: boolean;
  is_administrator: boolean;
  permissions: string[];
  people: number;
  updated_at: string;
}

export interface Permission {
  key: string;
  /** The part of the app it belongs to. */
  group: string;
  label: string;
  description: string;
  /** Another one that always comes along. */
  needs: string[];
}

export type RoleEdit = Pick<TeamRole, "name" | "description" | "reach" | "is_default" | "permissions"> & {
  updated_at?: string;
};

export const teamService = {
  getPeople: async () => (await apiClient.get<{ people: Member[] }>("/team")).data.data.people,
  getPerson: async (id: string) => (await apiClient.get<PersonDetails>(`/team/${id}`)).data.data,
  invite: async (person: PersonEdit & { email: string }) =>
    (await apiClient.post<{ invitation: Invitation }>("/team", person)).data.data.invitation,
  inviteAgain: async (id: string, email?: string) =>
    (await apiClient.post<{ invitation: Invitation }>(`/team/${id}/invitation`, { email })).data.data.invitation,
  withdrawInvitation: (id: string) => apiClient.delete(`/team/${id}/invitation`),
  updatePerson: (id: string, edit: PersonEdit) => apiClient.put(`/team/${id}`, edit),
  updatePeople: (ids: string[], edit: Pick<PersonEdit, "role_id" | "department_id" | "manager_id">) =>
    apiClient.put("/team", { ids, ...edit }),
  deactivate: (id: string, leaving: Leaving) => apiClient.post(`/team/${id}/deactivate`, leaving),
  activate: (id: string) => apiClient.post(`/team/${id}/activate`),
  importPeople: async (rows: ImportRow[], is_trial: boolean) =>
    (await apiClient.post<{ report: ImportReport }>("/team/import", { rows, is_trial }, 60_000)).data.data.report,

  getDepartments: async () =>
    (await apiClient.get<{ departments: Department[] }>("/departments")).data.data.departments,
  createDepartment: (edit: DepartmentEdit) => apiClient.post("/departments", edit),
  updateDepartment: (id: string, edit: DepartmentEdit) => apiClient.put(`/departments/${id}`, edit),
  deleteDepartment: (id: string, move_to?: string) => apiClient.delete(`/departments/${id}`, { move_to }),

  getRoles: async () => (await apiClient.get<{ roles: TeamRole[]; permissions: Permission[] }>("/roles")).data.data,
  createRole: (edit: RoleEdit) => apiClient.post("/roles", edit),
  updateRole: (id: string, edit: RoleEdit) => apiClient.put(`/roles/${id}`, edit),
  deleteRole: (id: string, move_to?: string) => apiClient.delete(`/roles/${id}`, { move_to }),
};
