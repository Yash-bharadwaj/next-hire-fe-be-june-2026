import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { IconButton } from "@/components/shared/IconButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { apiClient } from "@/lib/api";

interface FindByIdProps {
  /** What is looked for, for example "job". */
  noun: string;
  /** A list endpoint that can search by the short ID. */
  endpoint: string;
  /** Where the records are in the response, for example "jobs". */
  rowsKey: string;
  /** The field that holds the short ID people see, for example "job_id". */
  idField: string;
  /** The page of one record, without its id. */
  path: string;
}

type FoundRow = { id: string } & Record<string, unknown>;

/** Jumps from one record to another by typing its ID. Opens from a search button. */
export const FindById = ({ noun, endpoint, rowsKey, idField, path }: FindByIdProps) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [searching, setSearching] = useState(false);

  const find = async (event: FormEvent) => {
    event.preventDefault();
    const wanted = text.trim().toLowerCase();
    if (!wanted || searching) return;
    setSearching(true);
    try {
      const response = await apiClient.get<Record<string, FoundRow[]>>(endpoint, { search: wanted, limit: 10 });
      const rows = response.data.data?.[rowsKey] ?? [];
      const match =
        rows.find((row) => String(row[idField] ?? "").toLowerCase() === wanted) ?? (rows.length === 1 ? rows[0] : null);
      if (!match) {
        toast.error(`No ${noun} with the ID "${text.trim()}"`);
        return;
      }
      setOpen(false);
      setText("");
      navigate(`${path}/${match.id}`);
    } catch {
      toast.error("The search didn't work. Try again.");
    } finally {
      setSearching(false);
    }
  };

  if (!open) {
    return (
      <IconButton
        label={`Find a ${noun} by ID`}
        icon={Search}
        variant="outline"
        size="icon"
        onClick={() => setOpen(true)}
      />
    );
  }
  return (
    <form
      onSubmit={find}
      onBlur={(event) => !text && !event.currentTarget.contains(event.relatedTarget) && setOpen(false)}
    >
      <SearchInput
        value={text}
        onChange={setText}
        loading={searching}
        placeholder={`Enter ${noun} ID`}
        autoFocus
        className="w-52"
      />
    </form>
  );
};
