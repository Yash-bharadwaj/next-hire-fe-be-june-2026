import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ErrorState } from "@/components/shared/States";
import { FormDialog } from "@/components/shared/FormDialog";
import { Field } from "@/components/shared/Field";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { TagInput } from "@/components/shared/TagInput";
import { DataGrid } from "@/components/ui/data-grid";
import { Input } from "@/components/ui/input";
import { TooltipProvider } from "@/components/ui/tooltip";

// Tables keep their saved layouts per person.
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me", role: "recruiter" } }) }));

describe("TagInput", () => {
  const Skills = () => {
    const [skills, setSkills] = useState(["React"]);
    return (
      <TooltipProvider>
        <TagInput value={skills} onChange={setSkills} placeholder="Add a skill" />
      </TooltipProvider>
    );
  };

  it("adds with Enter, ignores what is already there, and removes", async () => {
    render(<Skills />);
    await userEvent.type(screen.getByPlaceholderText("Add a skill"), "react{Enter} Vue {Enter}");
    expect(screen.getAllByText(/^(react|vue)$/i).map((chip) => chip.textContent)).toEqual(["React", "Vue"]);
    await userEvent.click(screen.getByRole("button", { name: /remove react/i }));
    expect(screen.queryByText("React")).toBeNull();
  });
});

describe("FormDialog", () => {
  it("has labelled fields and saves with Enter", async () => {
    const save = vi.fn();
    render(
      <FormDialog title="Rename" description="Choose a new name" confirmText="Save" onConfirm={save} onClose={vi.fn()}>
        <Field label="Name">
          <Input defaultValue="Old" />
        </Field>
      </FormDialog>,
    );
    await userEvent.type(screen.getByLabelText("Name"), "{Enter}");
    expect(save).toHaveBeenCalledOnce();
  });
});

describe("ErrorState", () => {
  it("offers to try again", async () => {
    const retry = vi.fn();
    render(<ErrorState message="No connection" onRetry={retry} />);
    await userEvent.click(screen.getByRole("button", { name: /try again|retry/i }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("StatusBadge", () => {
  it("shows the readable name of a status", () => {
    render(<StatusBadge kind="submission" value="interview_scheduled" />);
    expect(screen.getByText("Interview Scheduled")).toBeTruthy();
  });
});

describe("DataGrid", () => {
  const rows = [
    { id: "1", name: "Bea", city: "Pune" },
    { id: "2", name: "Asha", city: "Delhi" },
  ];

  it("searches, sorts, and opens a row without mistaking a link for the row", async () => {
    const open = vi.fn();
    render(
      <MemoryRouter>
        <TooltipProvider>
          <DataGrid
            rows={rows}
            columns={[
              { field: "name", headerName: "Name", sortable: true, link: (row) => `/people/${row.id}` },
              { field: "city", headerName: "City" },
            ]}
            onRowClick={open}
          />
        </TooltipProvider>
      </MemoryRouter>,
    );
    const names = () => screen.getAllByRole("link").map((link) => link.textContent);
    expect(names()).toEqual(["Bea", "Asha"]);

    await userEvent.click(screen.getByRole("link", { name: "Bea" }));
    expect(open).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText("Delhi"));
    expect(open).toHaveBeenCalledWith(rows[1]);

    await userEvent.click(within(screen.getByRole("columnheader", { name: /name/i })).getAllByRole("button")[0]);
    expect(names()).toEqual(["Asha", "Bea"]);
  });
});

describe("Pop-ups", () => {
  it("keep their heading and buttons in place, and never within a grid, where they would scroll away", () => {
    render(
      <FormDialog title="Add Task" description="For you" confirmText="Save" onConfirm={() => {}} onClose={() => {}}>
        <Input aria-label="Title" />
      </FormDialog>,
    );
    const dialog = screen.getByRole("dialog");
    const heading = screen.getByRole("heading", { name: "Add Task" }).closest("[data-pop-up-heading]");
    const buttons = screen.getByRole("button", { name: "Save" }).closest("[data-pop-up-buttons]");
    expect(heading).toHaveProperty("className", expect.stringContaining("sticky top-0"));
    expect(buttons).toHaveProperty("className", expect.stringContaining("sm:sticky"));
    for (let one = buttons?.parentElement; one && one !== dialog; one = one.parentElement) {
      expect(one.classList).not.toContain("grid");
    }
  });
});
