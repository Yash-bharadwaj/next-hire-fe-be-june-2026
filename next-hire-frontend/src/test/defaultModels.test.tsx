import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DefaultsDialog } from "@/components/ai/DefaultsDialog";
import { costOfAll } from "@/lib/ai";
import { aiService, type AiFeature, type AiManagement } from "@/services/aiService";

const model = (id: string, kind: "text" | "search" = "text") => ({
  id,
  label: id.split("/")[1],
  provider: "openai" as const,
  kind,
  about: null,
  price: { input: 1, output: 1 },
  price_by: null,
  is_known: true,
});
const feature = (key: string, label: string, id: string, kind: "text" | "search" = "text"): AiFeature => ({
  key,
  label,
  description: "",
  kind,
  is_on: true,
  model: { id, label: id, provider: "openai" },
  problem: null,
});
const choice = (key: string, costs: Record<string, number>, is_exception = false) =>
  ({ key, costs, is_exception, backup: null, others: [] }) as unknown as AiManagement["choices"][number];

const TEXT_COSTS = { "openai/small": 1, "openai/big": 9 };
const manage = {
  choices: [
    choice("jobs", TEXT_COSTS),
    choice("scoring", TEXT_COSTS, true),
    choice("search_data", { "openai/embed": 0.1 }),
  ],
  models: [model("openai/small"), model("openai/big"), model("openai/embed", "search")],
  providers: [{ key: "openai", name: "OpenAI", can_search: true }],
  defaults: { model: "openai/small", backup: null },
  suggested: { model: "openai/small", backup: null, search_model: "openai/embed" },
} as unknown as AiManagement;
const features = [
  feature("jobs", "Read Job Descriptions", "openai/small"),
  feature("scoring", "Score Candidates", "openai/big"),
  feature("search_data", "Find Matching Candidates", "openai/embed", "search"),
];

const choose = async (box: string, option: RegExp) => {
  await userEvent.click(screen.getByRole("combobox", { name: box }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
};

describe("the default models", () => {
  it("shows what is set, and saves the default, its backup and the exceptions", async () => {
    const save = vi.spyOn(aiService, "saveDefaults").mockResolvedValue({} as never);
    const onClose = vi.fn();
    render(<DefaultsDialog features={features} manage={manage} onDone={async () => {}} onClose={onClose} />);
    expect(screen.getByRole("combobox", { name: "Model for Score Candidates" }).textContent).toContain("big");
    expect(screen.getByRole("combobox", { name: "Model for Read Job Descriptions" }).textContent).toBe("Default model");

    await choose("Backup Model", /big/);
    await choose("Model for Read Job Descriptions", /big/);
    await choose("Model for Score Candidates", /Default model/);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith({
      model: "openai/small",
      backup: "openai/big",
      exceptions: { jobs: "openai/big" },
      search_model: null,
    });
  });

  it("adds up what each use costs, as far as that is known", () => {
    expect(costOfAll([{ costs: { a: 1, b: 2, c: null } }, { costs: { a: 3, c: 1 } }])).toEqual({
      costs: { a: 4, b: null, c: null },
    });
    expect(costOfAll([])).toEqual({ costs: {} });
  });
});
