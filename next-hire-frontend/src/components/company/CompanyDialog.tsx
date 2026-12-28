import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { OptionSelect } from "@/components/shared/OptionSelect";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAction } from "@/hooks/useAction";
import { limitText, readLimit } from "@/lib/ai";
import { companyService, type Company } from "@/services/companyService";

interface DialogProps {
  company: Company;
  onDone: () => Promise<unknown>;
  onClose: () => void;
}

/** The name and owner of a company, and whether its AI may use our key. */
export const CompanyDialog = ({ company, onDone, onClose }: DialogProps) => {
  const { busy, runAndConfirm } = useAction();
  const [name, setName] = useState(company.name);
  const [owner, setOwner] = useState(company.owner?.id ?? "");
  const [mayUse, setMayUse] = useState(company.may_use_our_key);
  const [limit, setLimit] = useState(limitText(company.our_key_limit));
  // The company that runs the app always has it, and one with its own key never uses it.
  const canBorrow = !company.is_host && !company.has_own_key;
  const people = company.people.filter(({ is_active, id }) => is_active || id === company.owner?.id);

  const handleSave = async () => {
    const our_key_limit = readLimit(limit, false);
    if (our_key_limit === undefined) return toast.error("Enter an amount in dollars, or nothing for no limit");
    const input = { name: name.trim(), owner_id: owner || null, may_use_our_key: mayUse, our_key_limit };
    const isSaved = await runAndConfirm(() => companyService.update(company.id, input), {
      success: "Changes saved",
      failure: "Couldn't save the changes",
    });
    if (!isSaved) return;
    await onDone();
    onClose();
  };

  return (
    <FormDialog
      title="Edit Company"
      description="The owner is an administrator of the company, and looks after its AI: keys, models and limits."
      confirmText="Save"
      disabled={!name.trim()}
      busy={busy}
      onConfirm={handleSave}
      onClose={onClose}
    >
      <Field label="Company Name" required>
        <Input value={name} onChange={({ target }) => setName(target.value)} maxLength={120} />
      </Field>
      <Field label="Owner">
        <OptionSelect
          value={owner}
          onChange={setOwner}
          options={people.map((person) => ({ value: person.id, label: `${person.name} (${person.email})` }))}
          placeholder="Choose the owner"
        />
      </Field>
      {canBorrow && (
        <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
          <span>
            <span className="block font-medium">Allow Our AI Key</span>
            <span className="text-xs text-muted-foreground">
              You pay for what it uses, until the company adds its own key.
            </span>
          </span>
          <Switch checked={mayUse} onCheckedChange={setMayUse} aria-label="Allow Our AI Key" />
        </label>
      )}
      {canBorrow && mayUse && (
        <Field label="Cost per Month ($)" hint="What our key may cost this company.">
          <Input
            type="number"
            min={0}
            step="any"
            value={limit}
            onChange={({ target }) => setLimit(target.value)}
            placeholder="No limit"
          />
        </Field>
      )}
    </FormDialog>
  );
};

/** Moves someone here from another company, such as a colleague who signed up by themselves. */
export const AddToCompanyDialog = ({ company, companies, onDone, onClose }: DialogProps & { companies: Company[] }) => {
  const { busy, runAndConfirm } = useAction();
  const [person, setPerson] = useState("");
  const options = companies
    .filter(({ id }) => id !== company.id)
    .flatMap(({ name, people }) =>
      people
        .filter(({ is_active }) => is_active)
        .map((one) => ({ value: one.id, label: `${one.name} (${one.email}) · ${name}` })),
    );

  const handleAdd = async () => {
    const isMoved = await runAndConfirm(() => companyService.addPerson(company.id, person), {
      success: "User moved",
      failure: "Couldn't move the user",
    });
    if (!isMoved) return;
    await onDone();
    onClose();
  };

  return (
    <FormDialog
      title={`Add User to ${company.name}`}
      description="They leave the company they are in now, and start here with the default role. If nobody else is in it, its jobs, candidates and business partners come along."
      confirmText="Add User"
      disabled={!person}
      busy={busy}
      onConfirm={handleAdd}
      onClose={onClose}
    >
      <Field label="User" required>
        <Combobox value={person} onChange={setPerson} options={options} placeholder="Choose a user" />
      </Field>
    </FormDialog>
  );
};
