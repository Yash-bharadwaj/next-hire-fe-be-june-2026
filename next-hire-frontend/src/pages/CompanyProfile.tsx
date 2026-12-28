import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CompanyFields } from "@/components/company/CompanyFields";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { FormSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { findCompanyErrors, type CompanyDetails } from "@/lib/company";
import { companyService } from "@/services/companyService";

const KEY = ["company", "own"];

/** The name, address and other details of the own company. */
const CompanyProfile = () => {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const saved = useApiQuery({
    key: KEY,
    load: companyService.getOwn,
    failureMessage: "Couldn't load your company",
    missingShownByPage: true,
  });
  const [changes, setChanges] = useState<Partial<CompanyDetails>>({});
  const [errors, setErrors] = useState<Partial<Record<keyof CompanyDetails, string>>>({});

  const header = (
    <PageHeader
      title="Company Profile"
      description="What The Next Hire knows about your company. Only your team sees it."
    />
  );
  if (!saved.data) {
    return (
      <div className="space-y-4">
        {header}
        {saved.loading ? (
          <FormSkeleton label="Loading your company" />
        ) : (
          <ErrorState message={saved.error} onRetry={saved.refresh} />
        )}
      </div>
    );
  }

  const value = { ...saved.data, ...changes };
  const hasChanges = Object.keys(changes).some(
    (name) => value[name as keyof CompanyDetails] !== saved.data![name as keyof CompanyDetails],
  );

  const handleSave = async () => {
    // One that was there before the form asked for more can still change its name.
    const found = findCompanyErrors(value, ["name"]);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const company = await run(() => companyService.updateOwn(value), {
      success: "Changes saved",
      failure: "Couldn't save the changes",
    });
    if (!company) return;
    queryClient.setQueryData(KEY, company);
    setChanges({});
  };

  return (
    <div className="space-y-4">
      {header}
      <Card className="max-w-3xl">
        <CardContent className="pt-6">
          <form
            noValidate
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              handleSave();
            }}
          >
            <CompanyFields
              value={value}
              onChange={(next) => {
                setChanges({ ...changes, ...next });
                setErrors({});
              }}
              errors={errors}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={!hasChanges || busy} onClick={() => setChanges({})}>
                Undo Changes
              </Button>
              <Button type="submit" disabled={!hasChanges} loading={busy}>
                Save Changes
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default CompanyProfile;
