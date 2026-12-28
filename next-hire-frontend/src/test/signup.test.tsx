import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, type AxiosResponse } from "axios";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { findCompanyErrors, NO_DETAILS } from "@/lib/company";
import { queryClient } from "@/lib/queryClient";
import { afterCompanySignUp } from "@/lib/signup";
import { pageAfterSignIn } from "@/lib/signIn";
import Signup from "@/pages/Signup";
import Welcome from "@/pages/Welcome";
import { teamService, type TeamRole } from "@/services/teamService";

const signup = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ signup, isLoading: false, user: { may: ["team.manage"] } }),
}));

const Arrived = () => {
  const { pathname, search, state } = useLocation();
  return <output>{JSON.stringify({ page: pathname + search, state })}</output>;
};
const open = (address: string) =>
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[address]}>
          <Routes>
            <Route path="/auth/signup" element={<Signup />} />
            <Route path="/welcome" element={<Welcome />} />
            <Route path="*" element={<Arrived />} />
          </Routes>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
const type = (label: string, text: string) =>
  userEvent.type(screen.getByLabelText(label, { exact: false, selector: "input" }), text);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

const COMPANY = { ...NO_DETAILS, name: "Northwind", industry: "Technology", size: "11-50", country: "India" };

describe("signing up a company", () => {
  beforeEach(() => {
    signup.mockReset();
    sessionStorage.clear();
    queryClient.clear();
  });

  it("asks for what every company has before it goes on", async () => {
    open("/auth/signup");
    await press("Continue");
    expect(screen.getAllByText("Required")).toHaveLength(4);
    expect(screen.getByText("Tell Us About Your Company")).toBeTruthy();
  });

  it("stays on the form when the address can't receive emails, and goes on to the code when it can", async () => {
    sessionStorage.setItem("signup:company", JSON.stringify({ company: COMPANY }));
    open("/auth/signup?next=%2Fdashboard%2Fjobs");
    await press("Continue");
    await type("First Name", "Nia");
    await type("Work Email", "nia@nowhere.example");
    const [password, again] = screen.getAllByLabelText(/password/i, { selector: "input" });
    await userEvent.type(password, "Password@123");
    await userEvent.type(again, "Password@123");

    const message = "Enter a valid email address. This one can't receive emails";
    const data = { success: false, message, errors: [{ field: "email", message }] };
    signup.mockRejectedValueOnce(
      new AxiosError("400", "ERR", undefined, undefined, { status: 400, data } as AxiosResponse),
    );
    await press("Create Account");
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(screen.queryByRole("status")).toBeNull();

    signup.mockResolvedValueOnce({ emailSent: true, signupToken: "token" });
    await press("Create Account");
    const arrived = JSON.parse((await screen.findByRole("status")).textContent!);
    expect(arrived.page.startsWith("/auth/verify-otp?next=")).toBe(true);
    expect(pageAfterSignIn(arrived.page.slice(arrived.page.indexOf("?")))).toBe("/welcome?next=%2Fdashboard%2Fjobs");
    expect(arrived.state).toMatchObject({ email: "nia@nowhere.example", signupToken: "token", isNewCompany: true });
    const { name, ...details } = COMPANY;
    expect(signup).toHaveBeenLastCalledWith(
      expect.objectContaining({ role: "recruiter", first_name: "Nia", company_name: name, company: details }),
    );
    // What was typed is still there for whoever comes back, but never the password.
    expect(sessionStorage.getItem("signup:company")).toContain("nia@nowhere.example");
    expect(sessionStorage.getItem("signup:company")).not.toContain("Password@123");
  });

  it("finds what can't be right about a company", () => {
    expect(findCompanyErrors(COMPANY, ["name", "industry", "size", "country"])).toEqual({});
    expect(findCompanyErrors({ ...COMPANY, website: "acme", phone: "12", name: " " }, ["name"])).toEqual({
      name: "Required",
      website: "Enter a website, such as acme.com",
      phone: "Choose the country code of the phone number",
    });
    for (const website of ["acme.com", "https://www.acme.co.in/about", "http://acme.com:8080"]) {
      expect(findCompanyErrors({ ...COMPANY, website }, [])).toEqual({});
    }
    expect(pageAfterSignIn(afterCompanySignUp(""))).toBe("/welcome");
  });
});

describe("inviting the first colleagues", () => {
  const roles = [
    { id: "r1", name: "Recruiter", is_default: true },
    { id: "r2", name: "Team Lead", is_default: false },
  ] as TeamRole[];
  beforeEach(() => {
    queryClient.clear();
    vi.spyOn(teamService, "getRoles").mockResolvedValue({ roles, permissions: [] });
  });

  it("can be skipped", async () => {
    open("/welcome");
    await userEvent.click(await screen.findByRole("button", { name: "Skip for Now" }));
    expect(JSON.parse((await screen.findByRole("status")).textContent!).page).toBe("/dashboard");
  });

  it("keeps only those who couldn't be invited, with the reason", async () => {
    const invite = vi
      .spyOn(teamService, "invite")
      .mockResolvedValueOnce({ id: "1", email: "priya@acme.com", link: "https://x.example/1", sent: true })
      .mockRejectedValueOnce(new Error("ravi@acme.com is already in the team"));
    open("/welcome");
    const [first, second] = await screen.findAllByLabelText("First Name");
    const [firstEmail, secondEmail] = screen.getAllByLabelText("Email");
    await userEvent.type(first, "Priya");
    await userEvent.type(firstEmail, "priya@acme.com");
    await userEvent.type(second, "Ravi");
    await press("Send Invitations");
    expect((await screen.findByRole("alert")).textContent).toBe("Enter a valid email address");
    expect(invite).not.toHaveBeenCalled();
    await userEvent.type(secondEmail, "ravi@acme.com");
    await press("Send Invitations");
    await waitFor(() => expect(screen.getByText("ravi@acme.com is already in the team")).toBeTruthy());
    expect(invite).toHaveBeenCalledWith({ first_name: "Priya", email: "priya@acme.com", role_id: "r1" });
    expect(screen.getByText("has an email with the invitation", { exact: false })).toBeTruthy();
    expect(screen.getAllByLabelText("First Name")).toHaveLength(1);
  });
});
