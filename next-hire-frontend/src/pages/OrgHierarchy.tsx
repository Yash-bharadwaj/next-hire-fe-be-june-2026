import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Building2, ChevronsDownUp, ChevronsUpDown, List, Network, UserPlus } from "lucide-react";
import { ALL, FilterSelect } from "@/components/shared/FilterBar";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { RowsSkeleton } from "@/components/Skeletons";
import { DepartmentsView } from "@/components/team/DepartmentsView";
import type { Moving } from "@/components/team/OrgCard";
import { MARGIN, OrgChart, SMALLEST_AT_FIRST } from "@/components/team/OrgChart";
import { OrgList } from "@/components/team/OrgList";
import { PersonPanel } from "@/components/team/PersonPanel";
import { usePersonActions } from "@/components/team/usePersonActions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAction } from "@/hooks/useAction";
import { useConfirm } from "@/hooks/use-confirm";
import { useIsMobile } from "@/hooks/use-mobile";
import { useDepartments, usePeople, useRefreshTeam } from "@/hooks/useTeam";
import { departmentOptions, formatPeople, idsBelow, isPresent, isWithin, levelLabel, lineTo } from "@/lib/team";
import { layOutOrg } from "@/lib/orgLayout";
import { cn } from "@/lib/utils";
import { teamService, type Member } from "@/services/teamService";

type View = "chart" | "list" | "departments";
const VIEWS = [
  { id: "chart", label: "Chart", icon: Network },
  { id: "list", label: "List", icon: List },
  { id: "departments", label: "Departments", icon: Building2 },
] as const;

/** The list opens in full for a small company. */
const OPEN_IN_FULL = 40;
/** What the window has beside the chart: the sidebar and the space around the page. */
const BESIDE_CHART = 320;

/** Opens as many levels as fit in the chart at a readable size, and at least the one below the top. */
const levelsThatFit = (people: Member[], tops: Member[], leaders: Member[]): ReadonlySet<string> => {
  const room = (window.innerWidth - BESIDE_CHART - 2 * MARGIN) / SMALLEST_AT_FIRST;
  const deepest = Math.max(0, ...leaders.map(({ level }) => level ?? 0));
  let fitting = new Set<string>();
  for (let level = 0; level <= deepest; level++) {
    const open = new Set(leaders.filter((one) => (one.level ?? 0) <= level).map(({ id }) => id));
    const { width } = layOutOrg(
      tops.map(({ id }) => id),
      (id) => (open.has(id) ? people.filter(({ manager }) => manager?.id === id).map((one) => one.id) : []),
    );
    if (level > 0 && width > room) break;
    fitting = open;
  }
  return fitting;
};

const OrgHierarchy = () => {
  const { data, loading, missing, error, refresh: reload } = usePeople();
  const departments = useDepartments().data ?? [];
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const confirm = useConfirm();
  const refresh = useRefreshTeam();
  const { run } = useAction();
  /** Whose card is marked, and whether the panel with their details is open. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hasPanel, setHasPanel] = useState(false);
  const actions = usePersonActions({ onRemoved: () => setSelectedId(null) });
  const [focus, setFocus] = useState<{ id: string | null }>({ id: null });
  const [departmentId, setDepartmentId] = useState(ALL);
  const [open, setOpen] = useState<ReadonlySet<string> | null>(null);
  const [moving, setMoving] = useState<Member | null>(null);
  /** People without a manager or a team who were put in the chart to build a team under them. */
  const [started, setStarted] = useState<string[]>([]);

  const people = useMemo(() => (data ?? []).filter(isPresent), [data]);
  const leaders = useMemo(() => people.filter(({ reports }) => reports > 0), [people]);
  const isAlone = (person: Member) => !person.manager && person.reports === 0;
  const tops = useMemo(
    () => people.filter((one) => !one.manager && (one.reports > 0 || started.includes(one.id))),
    [people, started],
  );
  const alone = people.filter((one) => isAlone(one) && !started.includes(one.id));

  const askedView = params.get("view");
  const view: View = VIEWS.some(({ id }) => id === askedView) ? (askedView as View) : isMobile ? "list" : "chart";
  const setView = (next: View) => setParams(next === "chart" && !isMobile ? {} : { view: next }, { replace: true });

  const openAtFirst = useMemo(
    () =>
      view === "list" && people.length <= OPEN_IN_FULL
        ? new Set(leaders.map(({ id }) => id))
        : levelsThatFit(people, tops, leaders),
    [view, people, tops, leaders],
  );
  const opened = open ?? openAtFirst;

  /** Shows someone, wherever they are: opens every team above them. */
  const show = (id: string) => {
    const line = lineTo(id, people);
    setOpen(new Set([...opened, ...line.slice(0, -1).map((one) => one.id)]));
    if (line.length === 1 && isAlone(line[0])) setStarted((known) => [...new Set([...known, id])]);
    setSelectedId(id);
    setFocus({ id });
  };
  const openOnly = (ids: string[]) => {
    setOpen(new Set(ids));
    setFocus({ id: null });
  };
  const openPanel = (id: string) => {
    setSelectedId(id);
    setHasPanel(true);
  };
  const toggle = (id: string) => {
    const next = new Set(opened);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
  };

  // From a link to someone's place in the hierarchy.
  const askedFor = params.get("person");
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    if (!askedFor || shownFor.current === askedFor || !people.some(({ id }) => id === askedFor)) return;
    shownFor.current = askedFor;
    show(askedFor);
    setHasPanel(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedFor, people]);

  const moveTo = async (person: Member, manager: Member) => {
    const isSure = await confirm({
      title: `Move ${person.name} to ${manager.name}?`,
      description: `${person.name} will report to ${manager.name} and be ${levelLabel((manager.level ?? 0) + 1)}.${
        person.team_size > 0 ? ` Their team (${formatPeople(person.team_size)}) comes along.` : ""
      }`,
      confirmText: "Move",
    });
    if (!isSure) return;
    const done = await run(
      () => teamService.updatePerson(person.id, { manager_id: manager.id, updated_at: person.updated_at }),
      { success: `${person.name} reports to ${manager.name}`, failure: "Couldn't move them" },
    );
    if (!done) return;
    setOpen(new Set([...opened, manager.id]));
    await refresh();
  };

  const notUnder = useMemo(
    () => new Set(moving ? [moving.id, moving.manager?.id, ...idsBelow(moving.id, people)] : []),
    [moving, people],
  );
  const move: Moving | undefined = actions.mayManage
    ? {
        moving,
        onStart: setMoving,
        onEnd: () => setMoving(null),
        mayDropOn: ({ id }) => !notUnder.has(id),
        onDrop: (manager) => {
          setMoving(null);
          if (moving) void moveTo(moving, manager);
        },
      }
    : undefined;

  const isDimmed = (person: Member) =>
    departmentId !== ALL && !isWithin(person.department?.id, departmentId, departments);
  const selected = people.find(({ id }) => id === selectedId);
  const shared = { people, tops, open: opened, selectedId, isDimmed, onSelect: openPanel, onToggle: toggle };
  const departmentIds = departments.map(({ id }) => id);
  const levels = Math.max(0, ...people.map(({ level }) => level ?? 0)) + 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {actions.dialogs}
      {selected && hasPanel && (
        <PersonPanel
          person={selected}
          people={people}
          actions={actions}
          onSelect={show}
          onClose={() => setHasPanel(false)}
        />
      )}
      <PageHeader
        title="Org Hierarchy"
        description={
          tops.length > 0
            ? `Who reports to whom: ${formatPeople(people.length)} on ${levels} ${levels === 1 ? "level" : "levels"}`
            : "Who reports to whom"
        }
        actions={
          actions.mayManage && (
            <Button onClick={() => actions.addPerson()}>
              <UserPlus />
              Add User
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={view} onValueChange={(next) => setView(next as View)}>
          <TabsList>
            {VIEWS.map(({ id, label, icon: Icon }) => (
              <TabsTrigger key={id} value={id}>
                <Icon className="size-4" />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {view !== "departments" && (
          <>
            <Combobox
              aria-label="Find someone"
              className="w-full sm:w-60"
              placeholder="Find someone"
              searchPlaceholder="Type a name"
              options={people.map(({ id, name, job_title }) => ({
                value: id,
                label: job_title ? `${name}, ${job_title}` : name,
              }))}
              onChange={show}
            />
            <FilterSelect
              label="Department"
              allLabel="All departments"
              value={departmentId}
              onChange={setDepartmentId}
              options={departmentOptions(departments)}
            />
            {leaders.length > 0 && (
              <div className="ml-auto flex gap-2">
                <Button variant="outline" size="sm" onClick={() => openOnly(leaders.map(({ id }) => id))}>
                  <ChevronsUpDown />
                  Open All
                </Button>
                <Button variant="outline" size="sm" onClick={() => openOnly([])}>
                  <ChevronsDownUp />
                  Close All
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {view === "departments" ? (
        <DepartmentsView
          onShowPeople={(id) => {
            setDepartmentId(id);
            setView("chart");
          }}
        />
      ) : loading ? (
        <RowsSkeleton label="Loading the org hierarchy" />
      ) : missing ? (
        <ErrorState title="Couldn't load the org hierarchy" message={error} onRetry={reload} />
      ) : (
        <>
          {tops.length === 0 ? (
            <Card>
              <EmptyState
                icon={Network}
                title="Nobody reports to anyone yet"
                description={
                  actions.mayManage
                    ? "Start with whoever leads the company. Then drag people from the list below onto their manager."
                    : "The org hierarchy appears once an administrator has set who reports to whom."
                }
                action={
                  actions.mayManage && (
                    <Combobox
                      aria-label="Who leads the company"
                      className="w-64"
                      placeholder="Choose who leads the company"
                      options={people.map(({ id, name }) => ({ value: id, label: name }))}
                      onChange={(id) => setStarted([id])}
                    />
                  )
                }
              />
            </Card>
          ) : view === "chart" ? (
            <Card className="h-[max(26rem,calc(100dvh-19rem))] overflow-hidden bg-surface">
              <OrgChart {...shared} departmentIds={departmentIds} focus={focus} move={move} />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <OrgList {...shared} focus={focus} />
            </Card>
          )}

          {alone.length > 0 && (actions.mayManage || tops.length > 0) && (
            <Card className="space-y-3 p-4">
              <div>
                <h2 className="text-sm font-semibold">Not Placed Yet ({alone.length})</h2>
                <p className="text-xs text-muted-foreground">
                  They report to nobody and lead nobody.
                  {move && tops.length > 0 && view === "chart" && " Drag them onto their manager in the chart."}
                </p>
              </div>
              <ul className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
                {alone.map((person) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      onClick={() => openPanel(person.id)}
                      draggable={!!move}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/plain", person.name);
                        move?.onStart(person);
                      }}
                      onDragEnd={move?.onEnd}
                      className={cn(
                        "flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-3 text-sm shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        move && "cursor-grab active:cursor-grabbing",
                        isDimmed(person) && "opacity-40",
                      )}
                    >
                      <UserAvatar size="xs" name={person.name} src={person.profile_image_url} />
                      {person.name}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

export default OrgHierarchy;
