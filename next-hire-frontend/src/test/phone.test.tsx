import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Field } from "@/components/shared/Field";
import { PhoneInput } from "@/components/shared/PhoneInput";
import { findPhoneProblem, getPhoneCountries, toPhone, toPhoneEntry } from "@/lib/phone";
import { findProblem, type FormField } from "@/lib/valueForm";

const FIELDS: FormField[] = [{ name: "phone", label: "Phone", type: "phone" }];

describe("phone numbers", () => {
  it("offer every country with its code", () => {
    const labels = getPhoneCountries().map(({ label }) => label);
    expect(labels.length).toBeGreaterThan(240);
    expect(labels).toEqual(
      expect.arrayContaining(["India (+91)", "United States (+1)", "Canada (+1)", "Kosovo (+383)"]),
    );
  });

  it("are saved with the code, without the zero dialled at home", () => {
    expect(toPhone({ country: "IN", number: "9876543210" })).toBe("+91 98765 43210");
    expect(toPhone({ country: "GB", number: "07911 123456" })).toBe("+44 7911 123456");
    // In Italy the zero belongs to the number.
    expect(toPhone({ country: "IT", number: "06 1234 5678" })).toBe("+39 06 1234 5678");
    expect(toPhone({ country: "IN", number: " " })).toBe("");
  });

  it("open again with the same country", () => {
    expect(toPhoneEntry("+91 98765 43210")).toEqual({ country: "IN", number: "98765 43210" });
    expect(toPhoneEntry("+1 (416) 555-0100").country).toBe("CA");
    expect(toPhoneEntry("+1 555 000 0000").country).toBe("US");
    expect(toPhoneEntry("+1-555-2000").country).toBe("US");
    expect(toPhoneEntry("98765 43210")).toEqual({ country: "", number: "98765 43210" });
  });

  it("are refused when they can't be one", () => {
    expect(findPhoneProblem("+91 98765 43210")).toBeUndefined();
    expect(findPhoneProblem("+91 98765")).toMatch(/valid phone number/);
    expect(findPhoneProblem("+91 call me")).toMatch(/valid phone number/);
    expect(findPhoneProblem("98765 43210")).toMatch(/country code/);
    expect(findPhoneProblem("call me")).toMatch(/valid phone number/);
  });

  it("don't stop another change when an old one has no code", () => {
    const record = { phone: "98765 43210" };
    expect(findProblem(FIELDS, { phone: "98765 43210" }, record)).toBeUndefined();
    expect(findProblem(FIELDS, { phone: "98765 43211" }, record)).toMatch(/country code/);
    expect(findProblem(FIELDS, { phone: "" }, record)).toBeUndefined();
  });
});

describe("PhoneInput", () => {
  const Phone = ({ start = "" }) => {
    const [phone, setPhone] = useState(start);
    return (
      <>
        <Field label="Phone">
          <PhoneInput value={phone} onChange={setPhone} />
        </Field>
        <output>{phone}</output>
      </>
    );
  };
  const saved = () => screen.getByRole("status", { hidden: true }).textContent;
  const code = () => screen.getByRole("combobox", { name: "Country code" });
  const choose = async (search: string, option: string) => {
    await userEvent.click(code());
    await userEvent.type(screen.getByPlaceholderText(/search country/i), search);
    await userEvent.click(screen.getByRole("option", { name: option }));
  };

  it("takes the code first and then the number", async () => {
    render(<Phone />);
    await choose("india", "India (+91)");
    expect(saved()).toBe("");
    await userEvent.type(screen.getByLabelText("Phone"), "9876543210");
    expect(saved()).toBe("+91 98765 43210");
    expect(screen.getByLabelText("Phone")).toHaveProperty("value", "9876543210");
  });

  it("finds a country by its code, and keeps the number when it changes", async () => {
    render(<Phone start="+91 98765 43210" />);
    await choose("+971", "United Arab Emirates (+971)");
    expect(code().textContent).toBe("AE +971");
    expect(saved()).toMatch(/^\+971 ?9876/);
  });

  it("reads the country from a pasted number", async () => {
    render(<Phone />);
    await userEvent.click(screen.getByLabelText("Phone"));
    await userEvent.paste("+442079460958");
    expect(code().textContent).toBe("GB +44");
    expect(saved()).toBe("+44 20 7946 0958");
  });
});
