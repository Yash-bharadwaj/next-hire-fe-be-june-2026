import type { Response } from "express";
import { mayUse } from "../access/permissions";
import { covers } from "../access/viewer";
import { asyncHandler, createError } from "../middleware/errorHandler";
import type { AuthRequest } from "../middleware/auth";
import { TeamChange } from "../models";
import { updatePeople, updatePerson } from "../services/team/changes";
import { createDepartment, deleteDepartment, listDepartments, updateDepartment } from "../services/team/departments";
import { importPeople } from "../services/team/importing";
import { invite, inviteAgain, withdrawInvitation } from "../services/team/invitations";
import { activate, countOpenWork, deactivate } from "../services/team/leaving";
import { loadTeam, toMembers, type Member } from "../services/team/members";
import { createRole, deleteRole, listRoles, permissionCatalogue, updateRole } from "../services/team/roles";
import { userNames } from "../utils/userNames";

const mayManage = (req: AuthRequest) => mayUse(req.user!, "team.manage");

/** What colleagues see of each other: where they work and how to reach them, not when they sign in. */
const forColleagues = (member: Member): Member => ({
  ...member,
  phone: null,
  last_login_at: null,
  invite_expires_at: null,
});

/** Everyone who is here. Whoever manages the team also sees who has left. */
const visibleTeam = async (req: AuthRequest): Promise<Member[]> => {
  const members = toMembers(await loadTeam());
  if (mayManage(req)) return members;
  return members.filter(({ status }) => status !== "deactivated").map(forColleagues);
};

export const getTeam = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { people: await visibleTeam(req) } });
});

const HISTORY_SHOWN = 100;

export const getPerson = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const person = (await visibleTeam(req)).find((one) => one.id === id);
  if (!person) throw createError("This person isn't in the team", 404);
  // Colleagues see where someone works. The rest is for whoever leads or manages them.
  if (!mayManage(req) && !covers(req.user!, id)) return res.json({ success: true, data: { person } });
  const [open_work, history] = await Promise.all([
    countOpenWork(req.user!, id),
    TeamChange.findAll({ where: { user_id: id }, order: [["created_at", "DESC"]], limit: HISTORY_SHOWN }),
  ]);
  // That someone works on a confidential job is only for whoever may have to pass it on.
  const work = mayManage(req) ? open_work : { ...open_work, hidden_jobs: 0 };
  res.json({ success: true, data: { person, open_work: work, history } });
});

export const addPerson = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { email, first_name, last_name, job_title, phone, role_id, department_id, manager_id } = req.body;
  const details = { email, first_name, last_name, job_title, phone, role_id, department_id, manager_id };
  const invitation = await invite(req.user!, details);
  res.status(201).json({ success: true, data: { invitation } });
});

export const changePerson = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { first_name, last_name, job_title, phone, role_id, department_id, manager_id, updated_at } = req.body;
  const edit = { first_name, last_name, job_title, phone, role_id, department_id, manager_id };
  await updatePerson(req.user!, req.params.id, edit, updated_at);
  res.json({ success: true, message: "Changes saved" });
});

export const changePeople = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { ids, role_id, department_id, manager_id } = req.body;
  await updatePeople(req.user!, ids, { role_id, department_id, manager_id });
  res.json({ success: true, message: "Changes saved" });
});

export const sendNewInvitation = asyncHandler(async (req: AuthRequest, res: Response) => {
  const invitation = await inviteAgain(req.user!, req.params.id, req.body.email);
  res.json({ success: true, data: { invitation } });
});

export const removeInvitation = asyncHandler(async (req: AuthRequest, res: Response) => {
  await withdrawInvitation(req.user!, req.params.id);
  res.json({ success: true, message: "Invitation withdrawn" });
});

export const deactivatePerson = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { reports_to, work_to, with_placements } = req.body;
  await deactivate(req.user!, req.params.id, { reports_to, work_to, with_placements });
  res.json({ success: true, message: "User deactivated" });
});

export const activatePerson = asyncHandler(async (req: AuthRequest, res: Response) => {
  await activate(req.user!, req.params.id);
  res.json({ success: true, message: "User activated" });
});

export const importTeam = asyncHandler(async (req: AuthRequest, res: Response) => {
  const report = await importPeople(req.user!, req.body.rows, req.body.is_trial === true);
  res.json({ success: true, data: { report } });
});

export const getDepartments = asyncHandler(async (_req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { departments: await listDepartments() } });
});

const departmentEdit = ({ body }: AuthRequest) => ({
  name: body.name,
  parent_id: body.parent_id || null,
  head_id: body.head_id || null,
});

export const addDepartment = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = await createDepartment(departmentEdit(req));
  res.status(201).json({ success: true, message: "Department created", data: { id } });
});

export const changeDepartment = asyncHandler(async (req: AuthRequest, res: Response) => {
  await updateDepartment(req.params.id, departmentEdit(req));
  res.json({ success: true, message: "Changes saved" });
});

export const removeDepartment = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { userId, email } = req.user!;
  const name = (await userNames([userId])).get(userId) ?? email;
  await deleteDepartment(req.params.id, req.body.move_to || undefined, { id: userId, name });
  res.json({ success: true, message: "Department deleted" });
});

export const getRoles = asyncHandler(async (req: AuthRequest, res: Response) => {
  const permissions = permissionCatalogue(req.user!);
  res.json({ success: true, data: { roles: await listRoles(req.user!), permissions } });
});

const roleEdit = ({ body: { name, description, permissions, reach, is_default } }: AuthRequest) => ({
  name,
  description: description || null,
  permissions,
  reach,
  is_default: is_default === true,
});

export const addRole = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = await createRole(req.user!, roleEdit(req));
  res.status(201).json({ success: true, message: "Role created", data: { id } });
});

export const changeRole = asyncHandler(async (req: AuthRequest, res: Response) => {
  await updateRole(req.user!, req.params.id, roleEdit(req), req.body.updated_at);
  res.json({ success: true, message: "Changes saved" });
});

export const removeRole = asyncHandler(async (req: AuthRequest, res: Response) => {
  await deleteRole(req.user!, req.params.id, req.body.move_to || undefined);
  res.json({ success: true, message: "Role deleted" });
});
