import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/lib/queryClient";
import AcceptInvitation from "@/pages/AcceptInvitation";
import { authService } from "@/services/authService";

const enterWith = vi.fn((open: () => Promise<unknown>) => open());
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ enterWith }) }));

const openInvitation = (last_name: string | null) => {
  vi.spyOn(authService, "readInvitation").mockResolvedValue({
    first_name: "Mahesh",
    last_name,
    email: "m@example.com",
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/join?key=abc"]}>
        <AcceptInvitation />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("joining with an invitation", () => {
  beforeEach(() => queryClient.clear());

  it("works for someone with one name only", async () => {
    const accept = vi.spyOn(authService, "acceptInvitation").mockResolvedValue({} as never);
    openInvitation(null);
    const [password, again] = await screen.findAllByLabelText(/password/i, { selector: "input" });
    const join = screen.getByRole<HTMLButtonElement>("button", { name: "Join" });
    expect(join.disabled).toBe(true);
    await userEvent.type(password, "Password@123");
    await userEvent.type(again, "Password@123");
    expect(join.disabled).toBe(false);
    await userEvent.click(join);
    await waitFor(() =>
      expect(accept).toHaveBeenCalledWith({
        key: "abc",
        first_name: "Mahesh",
        last_name: "",
        password: "Password@123",
      }),
    );
  });

  it("still needs a first name", async () => {
    openInvitation("Rao");
    const [password, again] = await screen.findAllByLabelText(/password/i, { selector: "input" });
    await userEvent.type(password, "Password@123");
    await userEvent.type(again, "Password@123");
    await userEvent.clear(screen.getByLabelText("First Name"));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Join" }).disabled).toBe(true);
  });
});
