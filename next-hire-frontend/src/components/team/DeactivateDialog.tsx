import { useState } from "react";
import { Link } from "react-router-dom";
import { Banner } from "@/components/shared/Banner";
import { CheckField } from "@/components/shared/CheckField";
import { Field } from "@/components/shared/Field";
import { FormDialog } from "@/components/shared/FormDialog";
import { RowsSkeleton } from "@/components/Skeletons";
import { Combobox } from "@/components/ui/combobox";
import { useAction } from "@/hooks/useAction";
import { usePeople, usePerson, useRefreshTeam } from "@/hooks/useTeam";
import { formatCount, formatDateTime } from "@/lib/format";
import { formatPeople, managerOptions } from "@/lib/team";
import { teamService, type Member, type OpenWork } from "@/services/teamService";

const LEAVE_WORK = { value: "", label: "Leave it where it is" };

const listWork = ({ jobs, clients, tasks }: OpenWork) =>
  [
    jobs && formatCount(jobs, "open job"),
    clients && formatCount(clients, "business partner"),
    tasks && formatCount(tasks, "open task"),
  ]
    .filter(Boolean)
    .join(", ");

/** Someone leaves: who leads their team, and who goes on with their work. */
export const DeactivateDialog = ({ person, onClose }: { person: Member; onClose: () => void }) => {
  const people = usePeople().data ?? [];
  const details = usePerson(person.id);
  const refresh = useRefreshTeam();
  const { busy, runAndConfirm } = useAction();
  const [leaderId, setLeaderId] = useState(person.manager?.id ?? "");
  const [heirId, setHeirId] = useState("");
  const [withPlacements, setWithPlacements] = useState(false);

  // One of their own team can take over, so only the person themselves is left out.
  const leaders = managerOptions(people).filter(({ value }) => value !== person.id);
  const heirs = people
    .filter((one) => one.status === "active" && one.id !== person.id)
    .map(({ id, name }) => ({ value: id, label: name }));
  const work = details.data?.open_work;
  const summary = work && listWork(work);
  const hasWork = !!work && (!!summary || work.placements > 0);

  const deactivate = async () => {
    const leaving = { reports_to: leaderId || null, work_to: heirId || null, with_placements: withPlacements };
    const done = await runAndConfirm(() => teamService.deactivate(person.id, leaving), {
      success: `${person.name} deactivated`,
      failure: "Couldn't deactivate this user",
    });
    if (!done) return;
    await refresh();
    onClose();
  };

  return (
    <FormDialog
      title={`Deactivate ${person.name}?`}
      description="They are signed out and can't sign in again. Everything they did stays, under their name."
      confirmText="Deactivate"
      disabled={details.loading}
      busy={busy}
      onConfirm={deactivate}
      onClose={onClose}
    >
      {details.loading && <RowsSkeleton label="Loading their work" rows={2} />}
      {person.reports > 0 && (
        <Field
          label="Who leads their team?"
          hint={`${formatPeople(person.reports)} ${person.reports === 1 ? "reports" : "report"} to ${person.name}`}
        >
          <Combobox options={leaders} value={leaderId} onChange={setLeaderId} />
        </Field>
      )}
      {hasWork && (
        <Field label="Who goes on with their work?" hint={summary || undefined}>
          <Combobox options={[LEAVE_WORK, ...heirs]} value={heirId} onChange={setHeirId} />
        </Field>
      )}
      {!!work?.placements && heirId && (
        <CheckField
          checked={withPlacements}
          onChange={setWithPlacements}
          label={`Also hand over ${formatCount(work.placements, "running placement")}. Their commission then counts for the new person.`}
        />
      )}
      {!!work?.hidden_jobs && (
        <Banner tone="warning" title={`${formatCount(work.hidden_jobs, "confidential job")} not included`}>
          Only an administrator or someone on {work.hidden_jobs === 1 ? "that job" : "those jobs"} can give them to
          somebody else.
        </Banner>
      )}
      {!!work?.interviews.length && (
        <Banner tone="warning" title={`${formatCount(work.interviews.length, "planned interview")} to pass on`}>
          <p>Open each one to choose another interviewer.</p>
          <ul className="space-y-0.5">
            {work.interviews.slice(0, 5).map(({ id, scheduled_at, job, candidate }) => (
              <li key={id}>
                <Link to={`/dashboard/interviews/${id}`} target="_blank" className="underline">
                  {[candidate, job].filter(Boolean).join(", ") || "Interview"}
                </Link>{" "}
                {formatDateTime(scheduled_at)}
              </li>
            ))}
          </ul>
        </Banner>
      )}
      {!!work?.events && (
        <p className="text-sm text-muted-foreground">
          {formatCount(work.events, "event")} of theirs {work.events === 1 ? "is" : "are"} on and will stop running.
        </p>
      )}
    </FormDialog>
  );
};
