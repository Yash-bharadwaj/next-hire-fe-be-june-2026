import { Field } from "@/components/shared/Field";
import React, { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetFooter } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  BusinessPartner,
  CreateBusinessPartnerRequest,
  BusinessPartnerFields,
  BusinessPartnerSource,
  BusinessPartnerStatus,
  BusinessPartnerPriority,
  CompanySize,
  businessPartnerService,
} from "@/services/businessPartnerService";
import { CountrySelect, StateSelect, CitySelect } from "@/components/location-fields";

interface FormState {
  name: string;
  primary_email: string;
  primary_phone: string;
  website: string;
  domain: string;
  is_lead: boolean;
  is_client: boolean;
  is_vendor: boolean;
  address1: string;
  address2: string;
  city: string;
  state: string;
  country: string;
  postal_code: string;
  industry: string;
  company_size: CompanySize | "";
  annual_revenue: string;
  tax_id: string;
  source: BusinessPartnerSource;
  status: BusinessPartnerStatus;
  priority: BusinessPartnerPriority;
  notes: string;
}

const emptyForm: FormState = {
  name: "",
  primary_email: "",
  primary_phone: "",
  website: "",
  domain: "",
  is_lead: false,
  is_client: false,
  is_vendor: false,
  address1: "",
  address2: "",
  city: "",
  state: "",
  country: "",
  postal_code: "",
  industry: "",
  company_size: "",
  annual_revenue: "",
  tax_id: "",
  source: "other",
  status: "prospect",
  priority: "medium",
  notes: "",
};

interface BusinessPartnerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  initialData?: BusinessPartner | null;
  onSubmit: (data: CreateBusinessPartnerRequest) => Promise<boolean>;
}

const BusinessPartnerFormDialog: React.FC<BusinessPartnerFormDialogProps> = ({
  open,
  onOpenChange,
  mode,
  initialData,
  onSubmit,
}) => {
  const [formData, setFormData] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [leftEmail, setLeftEmail] = useState(false);
  const isEmailWrong = !!formData.primary_email.trim() && !/^\S+@\S+\.\S+$/.test(formData.primary_email.trim());
  const showsEmailError = leftEmail && isEmailWrong;
  // The client that has this name already, so that nobody adds the same company twice.
  const [namesake, setNamesake] = useState("");
  const isNamesake = (name: string) => name.trim().toLowerCase() === formData.name.trim().toLowerCase();
  const lookForNamesake = async () => {
    const name = formData.name.trim();
    if (!name || mode === "edit") return;
    const found = await businessPartnerService.getBusinessPartners({ scope: "all", search: name }).catch(() => null);
    setNamesake(found?.data.businessPartners.find((partner) => isNamesake(partner.name))?.name ?? "");
  };

  useEffect(() => {
    if (!open) return;
    setLeftEmail(false);
    setNamesake("");

    if (mode === "edit" && initialData) {
      setFormData({
        name: initialData.name || "",
        primary_email: initialData.primary_email || "",
        primary_phone: initialData.primary_phone || "",
        website: initialData.website || "",
        domain: initialData.domain || "",
        is_lead: !!initialData.is_lead,
        is_client: !!initialData.is_client,
        is_vendor: !!initialData.is_vendor,
        address1: initialData.address1 || "",
        address2: initialData.address2 || "",
        city: initialData.city || "",
        state: initialData.state || "",
        country: initialData.country || "",
        postal_code: initialData.postal_code || "",
        industry: initialData.industry || "",
        company_size: initialData.company_size || "",
        annual_revenue:
          initialData.annual_revenue !== undefined && initialData.annual_revenue !== null
            ? initialData.annual_revenue.toString()
            : "",
        tax_id: initialData.tax_id || "",
        source: initialData.source || "other",
        status: initialData.status || "prospect",
        priority: initialData.priority || "medium",
        notes: initialData.notes || "",
      });
    } else {
      setFormData(emptyForm);
    }
  }, [open, mode, initialData]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async () => {
    if (!formData.name.trim()) return;
    setLeftEmail(true);
    if (isEmailWrong) return;

    // Send empty fields too when editing, or clearing one would not be saved.
    const blank = mode === "edit" ? null : undefined;
    const text = (value: string) => value.trim() || blank;

    const payload: BusinessPartnerFields & { name: string } = {
      name: formData.name.trim(),
      is_lead: formData.is_lead,
      is_client: formData.is_client,
      is_vendor: formData.is_vendor,
      source: formData.source,
      status: formData.status,
      priority: formData.priority,
      primary_email: text(formData.primary_email),
      primary_phone: text(formData.primary_phone),
      website: text(formData.website),
      domain: text(formData.domain),
      address1: text(formData.address1),
      address2: text(formData.address2),
      city: text(formData.city),
      state: text(formData.state),
      country: text(formData.country),
      postal_code: text(formData.postal_code),
      industry: text(formData.industry),
      company_size: (formData.company_size as CompanySize) || blank,
      annual_revenue: formData.annual_revenue.trim() ? parseFloat(formData.annual_revenue) : blank,
      tax_id: text(formData.tax_id),
      notes: text(formData.notes),
    };

    setSaving(true);
    const success = await onSubmit(payload);
    setSaving(false);
    if (success) onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl flex flex-col p-0">
        {/* Fixed header */}
        <SheetHeader className="px-6 py-4 border-b">
          <SheetTitle>{mode === "create" ? "Add Business Partner" : "Edit Business Partner"}</SheetTitle>
          <SheetDescription>The company, how to reach it and who looks after it.</SheetDescription>
        </SheetHeader>

        {/* Scrollable form body — single flat grid so every label+input aligns */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            {/* Company Name — full width */}
            <Field
              label="Company Name"
              required
              className="col-span-2"
              hint={
                namesake &&
                isNamesake(namesake) &&
                "There is a client with this name already. Add it only if this is another company."
              }
            >
              <Input
                value={formData.name}
                onChange={(e) => update("name", e.target.value)}
                onBlur={lookForNamesake}
                placeholder="Acme Corporation"
              />
            </Field>

            {/* Email */}
            <Field label="Primary Email" error={showsEmailError && "Enter an address such as contact@acme.com"}>
              <Input
                type="email"
                value={formData.primary_email}
                onBlur={() => setLeftEmail(true)}
                onChange={(e) => update("primary_email", e.target.value)}
                placeholder="contact@acme.com"
              />
            </Field>

            {/* Phone */}
            <Field label="Primary Phone">
              <Input
                value={formData.primary_phone}
                onChange={(e) => update("primary_phone", e.target.value)}
                placeholder="+1 (555) 123-4567"
              />
            </Field>

            {/* Website */}
            <Field label="Website">
              <Input
                value={formData.website}
                onChange={(e) => update("website", e.target.value)}
                placeholder="https://acme.com"
              />
            </Field>

            {/* Domain */}
            <Field label="Domain">
              <Input
                value={formData.domain}
                onChange={(e) => update("domain", e.target.value)}
                placeholder="acme.com"
              />
            </Field>

            {/* Partner Type — full width */}
            <div className="col-span-2">
              <Label className="mb-1.5 block text-sm font-medium">Partner Type</Label>
              <div className="flex gap-6">
                {(["lead", "client", "vendor"] as const).map((type) => (
                  <div key={type} className="flex items-center gap-2">
                    <Checkbox
                      id={`bp-is-${type}`}
                      checked={formData[`is_${type}` as keyof FormState] as boolean}
                      onCheckedChange={(checked) => update(`is_${type}` as keyof FormState, checked === true)}
                    />
                    <Label htmlFor={`bp-is-${type}`} className="text-sm font-normal cursor-pointer capitalize">
                      {type}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            {/* Address Line 1 — full width */}
            <Field label="Address Line 1" className="col-span-2">
              <Input value={formData.address1} onChange={(e) => update("address1", e.target.value)} />
            </Field>

            {/* Address Line 2 — full width */}
            <Field label="Address Line 2" className="col-span-2">
              <Input value={formData.address2} onChange={(e) => update("address2", e.target.value)} />
            </Field>

            {/* Country */}
            <Field label="Country">
              <CountrySelect
                value={formData.country}
                onChange={(value) => {
                  update("country", value);
                  update("state", "");
                  update("city", "");
                }}
              />
            </Field>

            {/* State */}
            <Field label="State">
              <StateSelect
                country={formData.country}
                value={formData.state}
                onChange={(value) => {
                  update("state", value);
                  update("city", "");
                }}
              />
            </Field>

            {/* City */}
            <Field label="City">
              <CitySelect
                country={formData.country}
                state={formData.state}
                value={formData.city}
                onChange={(value) => update("city", value)}
              />
            </Field>

            {/* Postal Code */}
            <Field label="Postal Code">
              <Input value={formData.postal_code} onChange={(e) => update("postal_code", e.target.value)} />
            </Field>

            {/* Industry */}
            <Field label="Industry">
              <Input value={formData.industry} onChange={(e) => update("industry", e.target.value)} />
            </Field>

            {/* Company Size */}
            <Field label="Company Size">
              <Select
                value={formData.company_size || undefined}
                onValueChange={(value) => update("company_size", value as CompanySize)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select size" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="startup">Startup</SelectItem>
                  <SelectItem value="small">Small</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="large">Large</SelectItem>
                  <SelectItem value="enterprise">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {/* Annual Revenue */}
            <Field label="Annual Revenue ($)">
              <Input
                type="number"
                min="0"
                value={formData.annual_revenue}
                onChange={(e) => update("annual_revenue", e.target.value)}
              />
            </Field>

            {/* Tax ID */}
            <Field label="Tax ID">
              <Input value={formData.tax_id} onChange={(e) => update("tax_id", e.target.value)} />
            </Field>

            {/* Source */}
            <Field label="Source">
              <Select
                value={formData.source}
                onValueChange={(value) => update("source", value as BusinessPartnerSource)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="referral">Referral</SelectItem>
                  <SelectItem value="website">Website</SelectItem>
                  <SelectItem value="cold_call">Cold Call</SelectItem>
                  <SelectItem value="trade_show">Trade Show</SelectItem>
                  <SelectItem value="linkedin">LinkedIn</SelectItem>
                  <SelectItem value="email_campaign">Email Campaign</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {/* Status */}
            <Field label="Status">
              <Select
                value={formData.status}
                onValueChange={(value) => update("status", value as BusinessPartnerStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="prospect">Prospect</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                  <SelectItem value="on_hold">On Hold</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {/* Priority — half width, followed by empty cell so Notes starts flush */}
            <Field label="Priority">
              <Select
                value={formData.priority}
                onValueChange={(value) => update("priority", value as BusinessPartnerPriority)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {/* Empty cell to keep grid even */}
            <div />

            {/* Notes — full width */}
            <Field label="Notes" className="col-span-2">
              <Textarea
                value={formData.notes}
                onChange={(e) => update("notes", e.target.value)}
                rows={3}
                placeholder="Any additional notes about this partner..."
              />
            </Field>
          </div>
        </div>

        {/* Fixed footer */}
        <SheetFooter className="px-6 py-3 border-t">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!formData.name.trim()} loading={saving}>
            {mode === "create" ? "Add Business Partner" : "Save Changes"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};

export default BusinessPartnerFormDialog;
