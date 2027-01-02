import { Link, useSearchParams } from "react-router-dom";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Network, Pencil, Save, X } from "lucide-react";
import { teamUrls } from "@/lib/team";
import { toast } from "sonner";
import { AvatarUpload } from "@/components/profile/AvatarUpload";
import { ExperienceSection } from "@/components/profile/ExperienceSection";
import { ProfileSectionCard } from "@/components/profile/ProfileSectionCard";
import { PROFILE_KINDS } from "@/components/profile/profileFields";
import { ResumesSection } from "@/components/profile/ResumesSection";
import { SkillsSection } from "@/components/profile/SkillsSection";
import { FormSkeleton } from "@/components/Skeletons";
import { Field } from "@/components/shared/Field";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useUnsavedParts } from "@/hooks/usePartForms";
import { useAskBeforeLeaving } from "@/hooks/useUnsavedChanges";
import { findMissing, toFormValues, toServerValues, type FormValues } from "@/lib/valueForm";

// Lists that are saved entry by entry, not with the rest of the form.
const CANDIDATE_TABS = [
  { tab: "Experience", content: ExperienceSection },
  { tab: "Skills", content: SkillsSection },
  { tab: "Documents", content: ResumesSection },
];

export default function MyProfile() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const role = user?.role === "vendor" || user?.role === "recruiter" ? user.role : "candidate";
  const kind = PROFILE_KINDS[role];
  const fields = kind.sections.flatMap((section) => section.fields);
  const profileKey = ["my-profile", role];
  const { data, loading, error, refresh } = useApiQuery({
    key: profileKey,
    load: kind.load,
    failureMessage: "Couldn't load profile",
  });
  const { busy, run } = useAction();
  const [tab, setTab] = useState(useSearchParams()[0].get("tab") ?? "");
  /** What was typed while editing; null when not editing. */
  const [draft, setDraft] = useState<FormValues | null>(null);
  const { hasUnsavedParts } = useUnsavedParts();
  const before = JSON.stringify(data && toFormValues(fields, data));
  const leave = useAskBeforeLeaving(hasUnsavedParts || (draft !== null && JSON.stringify(draft) !== before));

  if (loading) return <FormSkeleton label="Loading profile" />;
  if (!data) return <ErrorState title={error ?? "Couldn't load profile"} onRetry={refresh} />;

  const saved = toFormValues(fields, data);
  const values = draft ?? saved;
  const editing = draft !== null;
  const name = kind.nameFields
    .map((field) => values[field])
    .filter(Boolean)
    .join(" ");

  const handleSave = async () => {
    const missing = findMissing(fields, values);
    if (missing) {
      setTab(kind.sections.find((section) => section.fields.includes(missing))!.tab);
      toast.error(`${missing.label} is required`);
      return;
    }
    const profile = await run(() => kind.save(toServerValues(fields, values)), {
      success: "Profile updated",
      failure: "Couldn't update profile",
    });
    if (!profile) return;
    queryClient.setQueryData(profileKey, profile);
    setDraft(null);
  };

  const actions = editing ? (
    <>
      <Button variant="outline" onClick={() => void leave(() => setDraft(null))} disabled={busy}>
        <X />
        Cancel
      </Button>
      <Button onClick={handleSave} loading={busy}>
        <Save />
        Save Changes
      </Button>
    </>
  ) : (
    <>
      {user?.role === "recruiter" && (
        <Button variant="outline" asChild>
          <Link to={teamUrls.person(user.id)}>
            <Network />
            My Place in the Team
          </Link>
        </Button>
      )}
      <Button onClick={() => setDraft(saved)}>
        <Pencil />
        Edit Profile
      </Button>
    </>
  );

  const [personal, ...otherSections] = kind.sections.map((section) => ({
    tab: section.tab,
    content: (
      <ProfileSectionCard
        section={section}
        values={values}
        editing={editing}
        onChange={(changes) => setDraft((known) => ({ ...(known ?? saved), ...changes }))}
        extra={
          section === kind.sections[0] && (
            <Field label="Email" hint="Email cannot be changed">
              <Input type="email" value={user?.email ?? ""} disabled />
            </Field>
          )
        }
      >
        {section === kind.sections[0] && <AvatarUpload name={name} editing={editing} />}
      </ProfileSectionCard>
    ),
  }));
  const lists = role === "candidate" ? CANDIDATE_TABS.map((list) => ({ ...list, content: <list.content /> })) : [];
  const tabs = [personal, otherSections[0], ...lists, ...otherSections.slice(1)];

  return (
    <div className="space-y-4">
      <PageHeader title="My Profile" description="Manage your personal information and preferences" actions={actions} />
      <Tabs value={tabs.some((entry) => entry.tab === tab) ? tab : personal.tab} onValueChange={setTab}>
        <TabsList>
          {tabs.map((entry) => (
            <TabsTrigger key={entry.tab} value={entry.tab}>
              {entry.tab}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((entry) => (
          <TabsContent key={entry.tab} value={entry.tab} keep={hasUnsavedParts}>
            {entry.content}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
