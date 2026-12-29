import { Spinner } from "@/components/ui/spinner";
import { useState, type ReactNode } from "react";
import { Briefcase, Download, Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { AiPanel } from "@/components/shared/AiPanel";
import { AiProgress } from "@/components/shared/AiProgress";
import { Banner } from "@/components/shared/Banner";
import { CheckField } from "@/components/shared/CheckField";
import { DatePicker } from "@/components/shared/DatePicker";
import { Field } from "@/components/shared/Field";
import { FileDropzone } from "@/components/shared/FileDropzone";
import { ALL, FilterBar } from "@/components/shared/FilterBar";
import { IconButton } from "@/components/shared/IconButton";
import { PasswordInput } from "@/components/shared/IconInput";
import { PageHeader } from "@/components/shared/PageHeader";
import { RefreshButton } from "@/components/shared/RefreshButton";
import { SimpleTable } from "@/components/shared/SimpleTable";
import { StatCardGrid } from "@/components/shared/StatCard";
import { AccessDenied, EmptyState, ErrorState } from "@/components/shared/States";
import { ScoreBadge, StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { CardListSkeleton, DetailSkeleton, FormSkeleton, RowsSkeleton, TableSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ListPagination } from "@/components/ui/list-pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/hooks/use-confirm";
import { DOCUMENTS } from "@/lib/documents";
import { STATUS, TONE_CLASSES, type StatusKind, type Tone } from "@/lib/status";

const PEOPLE = [
  { name: "Priya Shah", role: "Recruiter", status: "active" },
  { name: "Tom Berg", role: "Vendor", status: "inactive" },
];
const ROLES = [
  { value: "recruiter", label: "Recruiter" },
  { value: "vendor", label: "Vendor" },
];

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card>
    <CardHeader>
      <CardTitle className="text-base">{title}</CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">{children}</CardContent>
  </Card>
);

const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-3">{children}</div>
);

/** Every shared element in every state, so a change to one can be checked in one place. */
const Preview = () => {
  const confirm = useConfirm();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("recruiter");
  const [day, setDay] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <PageHeader
        title="Shared Elements"
        count={27}
        description="Only visible while developing"
        actions={
          <>
            <RefreshButton onClick={() => {}} />
            <Button>
              <Plus />
              Add
            </Button>
          </>
        }
      />

      <Section title="Buttons">
        <Row>
          <Button>Default</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
          <Button variant="destructive">Delete</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
        </Row>
        <Row>
          <IconButton label="Edit" icon={Pencil} />
          <IconButton label="Download" icon={Download} loading />
          <IconButton label="Delete" icon={Trash2} danger />
        </Row>
      </Section>

      <Section title="Chips">
        {(Object.keys(STATUS) as StatusKind[]).map((kind) => (
          <Row key={kind}>
            <span className="w-32 text-sm text-muted-foreground">{kind}</span>
            {Object.keys(STATUS[kind]).map((value) => (
              <StatusBadge key={value} kind={kind} value={value} />
            ))}
          </Row>
        ))}
        <Row>
          {(Object.keys(TONE_CLASSES) as Tone[]).map((tone) => (
            <ToneBadge key={tone} tone={tone}>
              {tone}
            </ToneBadge>
          ))}
          {[35, 65, 92].map((score) => (
            <ScoreBadge key={score} score={score} />
          ))}
        </Row>
      </Section>

      <Section title="Numbers">
        <StatCardGrid
          cards={[
            { title: "Open Jobs", value: 12, icon: Briefcase, tone: "blue", hint: "3 new this week", hintTone: "good" },
            { title: "Candidates", value: "1,204", icon: Users, tone: "purple", onClick: () => {} },
            {
              title: "Filled",
              value: "64%",
              icon: Briefcase,
              tone: "green",
              progress: { value: 64, label: "Goal 80%" },
            },
          ]}
        />
        <StatCardGrid cards={[]} loading />
      </Section>

      <Section title="Form Fields">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Name" required>
            <Input placeholder="Priya Shah" />
          </Field>
          <Field label="Email" error="Enter a valid email address">
            <Input defaultValue="priya@" />
          </Field>
          <Field label="Password" hint="At least 8 characters">
            <PasswordInput />
          </Field>
          <Field label="Role">
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Start Date">
            <DatePicker value={day} onChange={setDay} />
          </Field>
          <Field label="Disabled">
            <Input disabled value="Can't be changed" />
          </Field>
          <Field label="Comments" className="md:col-span-2">
            <Textarea />
          </Field>
          <div className="space-y-3">
            <CheckField label="Remote Only" />
            <CheckField label="Accept the terms" error="You need to accept the terms" />
            <Switch aria-label="Notifications" defaultChecked />
          </div>
        </div>
        <FileDropzone file={file} onChange={setFile} {...DOCUMENTS} />
      </Section>

      <Section title="Search and Filters">
        <FilterBar
          search={{ value: search, onChange: setSearch, placeholder: "Search people" }}
          filters={[{ label: "Role", allLabel: "All Roles", value: role, onChange: setRole, options: ROLES }]}
          onClear={() => setRole(ALL)}
        />
      </Section>

      <Section title="Table and Page Numbers">
        <SimpleTable
          rows={PEOPLE}
          rowKey={(person) => person.name}
          columns={[
            {
              header: "Name",
              cell: ({ name }) => (
                <Row>
                  <UserAvatar name={name} />
                  {name}
                </Row>
              ),
            },
            { header: "Role", cell: (person) => person.role },
            { header: "Status", cell: (person) => <StatusBadge kind="user" value={person.status} /> },
          ]}
        />
        <SimpleTable rows={[]} rowKey={String} columns={[{ header: "Name", cell: String }]} emptyText="No people yet" />
        <ListPagination
          page={page}
          pageSize={pageSize}
          totalItems={240}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </Section>

      <Section title="Messages">
        <Banner title="For your information">Something worth knowing.</Banner>
        <Banner tone="success">Your changes are live.</Banner>
        <Banner tone="warning" title="This job closes tomorrow" action={<Button size="sm">Extend</Button>} />
        <Banner tone="error">The file could not be read.</Banner>
        <Row>
          <Button variant="outline" onClick={() => toast.success("Saved")}>
            Success Toast
          </Button>
          <Button
            variant="outline"
            onClick={() => toast.error("Couldn't save", { description: "Try again in a minute." })}
          >
            Error Toast
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              confirm({
                title: "Delete this?",
                description: "This can't be undone.",
                confirmText: "Delete",
                variant: "destructive",
              })
            }
          >
            Confirmation
          </Button>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Dialog</Button>
            </DialogTrigger>
            <DialogContent size="sm">
              <DialogHeader>
                <DialogTitle>Rename</DialogTitle>
                <DialogDescription>Choose a short name.</DialogDescription>
              </DialogHeader>
              <Field label="Name">
                <Input />
              </Field>
              <DialogFooter>
                <Button>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </Row>
      </Section>

      <Section title="AI">
        <AiPanel title="Match score" description="Scored by AI" action={<ScoreBadge score={82} />}>
          <p className="text-sm">Strong React background, no Kubernetes on the profile.</p>
        </AiPanel>
        <AiProgress steps={["Reading the file", "Finding the skills", "Filling in the form"]} />
      </Section>

      <Section title="Tabs">
        <Tabs defaultValue="empty">
          <TabsList>
            <TabsTrigger value="empty">Empty</TabsTrigger>
            <TabsTrigger value="error">Error</TabsTrigger>
            <TabsTrigger value="denied">No Access</TabsTrigger>
            <TabsTrigger value="loading">Loading</TabsTrigger>
          </TabsList>
          <TabsContent value="empty">
            <EmptyState
              title="No jobs yet"
              description="Add the first one."
              action={<Button size="sm">Create Job</Button>}
            />
          </TabsContent>
          <TabsContent value="error">
            <ErrorState message="The server did not answer." onRetry={() => {}} />
          </TabsContent>
          <TabsContent value="denied">
            <AccessDenied message="Ask an administrator for access." />
          </TabsContent>
          <TabsContent value="loading" className="space-y-4">
            <div className="flex items-center gap-6">
              <Spinner />
              <Spinner className="size-8 text-primary" />
              <Button loading>Saving</Button>
            </div>
            <RowsSkeleton />
            <TableSkeleton rows={3} />
            <CardListSkeleton cards={2} />
            <DetailSkeleton />
            <FormSkeleton />
          </TabsContent>
        </Tabs>
      </Section>
    </main>
  );
};

export default Preview;
