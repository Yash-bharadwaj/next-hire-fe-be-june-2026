import { describe, expect, it } from "vitest";
import { CARD_HEIGHT, CARD_WIDTH, layOutOrg } from "@/lib/orgLayout";
import { departmentPath, idsBelow, lineTo, managerOptions, readCsv, readPeople, togglePermission } from "@/lib/team";
import type { Department, Member, Permission } from "@/services/teamService";

const person = (id: string, managerId?: string): Member =>
  ({ id, name: id, status: "active", manager: managerId ? { id: managerId, name: managerId } : null }) as Member;

describe("the org hierarchy", () => {
  const teams: Record<string, string[]> = {
    a: ["b", "c", ...Array.from({ length: 9 }, (_, index) => `x${index}`)],
    b: ["d", "e"],
    c: Array.from({ length: 3 }, (_, index) => `y${index}`),
    z: ["w"],
  };
  const { positions, lines } = layOutOrg(["a", "z"], (id) => teams[id] ?? []);

  it("shows everyone once, without cards on top of each other", () => {
    const cards = [...positions.values()];
    expect(cards).toHaveLength(2 + 11 + 2 + 3 + 1);
    cards.forEach((one, index) =>
      cards.slice(index + 1).forEach((other) => {
        const apart = Math.abs(one.x - other.x) >= CARD_WIDTH || Math.abs(one.y - other.y) >= CARD_HEIGHT;
        expect(apart).toBe(true);
      }),
    );
  });

  it("draws a line to everyone who has a manager, and puts managers above their team", () => {
    expect(lines).toHaveLength(positions.size - 2);
    for (const { from, to, path } of lines) {
      expect(positions.get(from)!.y).toBeLessThan(positions.get(to)!.y);
      expect(path).not.toContain("NaN");
    }
  });
});

describe("the team", () => {
  const people = [person("a"), person("b", "a"), person("c", "b"), person("d", "a")];

  it("knows who is above and below someone", () => {
    expect([...idsBelow("a", people)].sort()).toEqual(["b", "c", "d"]);
    expect(lineTo("c", people).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("never offers a manager who would close a circle", () => {
    expect(managerOptions(people, ["b"]).map(({ value }) => value)).toEqual(["", "a", "d"]);
  });

  it("ends even when the data runs in a circle", () => {
    const circle = [person("a", "b"), person("b", "a")];
    expect(idsBelow("a", circle).size).toBe(2);
    expect(lineTo("a", circle)).toHaveLength(2);
    const loop = [
      { id: "1", name: "One", parent_id: "2" },
      { id: "2", name: "Two", parent_id: "1" },
    ] as Department[];
    expect(departmentPath(loop[0], loop)).toBe("Two / One");
  });
});

describe("a file with people", () => {
  it("is read whichever way a spreadsheet saved it", () => {
    expect(readCsv('\uFEFFa;b\r\n"x; ""y""";2\r\n\r\n')).toEqual([
      ["a", "b"],
      ['x; "y"', "2"],
    ]);
    expect(readCsv('a,b\n"two\nlines",2')).toEqual([
      ["a", "b"],
      ["two\nlines", "2"],
    ]);
  });

  it("finds the columns by the names people give them", () => {
    const { rows, missing } = readPeople("Work Email,first name,Designation,Reports To\nx@y.com,Asha,Lead,z@y.com");
    expect(missing).toEqual([]);
    expect(rows[0]).toMatchObject({
      email: "x@y.com",
      first_name: "Asha",
      job_title: "Lead",
      manager_email: "z@y.com",
      role: "",
    });
    expect(readPeople("First Name,Email\n\nAsha,x@y.com\n\nRavi,z@y.com").lines).toEqual([3, 5]);
    expect(readPeople("Name\nAsha").missing).toEqual(["First Name", "Email"]);
  });
});

describe("the permissions of a role", () => {
  const permissions = [
    { key: "jobs.view", needs: [] },
    { key: "jobs.edit", needs: ["jobs.view"] },
    { key: "reports.view", needs: [] },
    { key: "jobs.delete", needs: ["jobs.edit"] },
  ] as Permission[];

  it("brings along what a permission needs", () => {
    expect(togglePermission([], "jobs.edit", permissions).sort()).toEqual(["jobs.edit", "jobs.view"]);
  });

  it("takes away what no longer makes sense", () => {
    expect(togglePermission(["jobs.view", "jobs.edit", "reports.view"], "jobs.view", permissions)).toEqual([
      "reports.view",
    ]);
  });
});
