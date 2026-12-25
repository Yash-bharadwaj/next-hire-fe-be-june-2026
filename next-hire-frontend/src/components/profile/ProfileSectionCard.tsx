import type { ReactNode } from "react";
import type { ProfileSection } from "@/components/profile/profileFields";
import { ValueFields } from "@/components/shared/ValueFields";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { FormValues } from "@/lib/valueForm";

interface ProfileSectionCardProps {
  section: ProfileSection;
  values: FormValues;
  editing: boolean;
  onChange: (changes: FormValues) => void;
  /** Shown above the fields. */
  children?: ReactNode;
  /** A field that can't be changed, shown after the others. */
  extra?: ReactNode;
}

export const ProfileSectionCard = ({
  section,
  values,
  editing,
  onChange,
  children,
  extra,
}: ProfileSectionCardProps) => (
  <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <section.icon className="h-5 w-5" />
        {section.title}
      </CardTitle>
      <CardDescription>{section.description}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-6">
      {children}
      <ValueFields fields={section.fields} values={values} onChange={onChange} disabled={!editing} extra={extra} />
    </CardContent>
  </Card>
);
