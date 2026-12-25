import { getErrorMessage } from "@/lib/errors";
import { formatFileSize } from "@/lib/format";
import { Field } from "@/components/shared/Field";
import { DatePicker } from "@/components/shared/DatePicker";
import { EmptyState } from "@/components/shared/States";
import { IconButton } from "@/components/shared/IconButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { ToneBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { differenceInDays, endOfDay, format, isBefore, parseISO } from "date-fns";
import {
  FileText,
  Upload,
  Download,
  Eye,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Plus,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { useConfirm } from "@/hooks/use-confirm";
import { cn } from "@/lib/utils";
import { openDocument } from "@/components/DocumentLink";
import { resolveDocumentUrl, fetchDocumentPreviewText } from "@/lib/api";

export type DocumentType = "PDF" | "DOC" | "DOCX" | "IMG" | "OTHER";

// document_type is a manually-picked dropdown value at upload time (and has
// no "TXT" option at all), so it's an unreliable signal for how to render a
// preview - the file extension on the name is the real source of truth.
// Anything that isn't a directly-embeddable PDF/image is sent to the backend
// for text extraction; the backend's real support list (PDF/DOCX/TXT) is
// the single source of truth for what succeeds vs. reports "unsupported".
type PreviewKind = "pdf" | "image" | "text";

const getPreviewKind = (doc: DocumentRecord): PreviewKind => {
  const name = doc.name.toLowerCase();
  // The extension is checked first and wins outright - a .txt file tagged
  // "PDF" in the dropdown (the field defaults to PDF and is easy to leave
  // unchanged) must still preview as text, not be forced into a PDF viewer.
  if (name.endsWith(".pdf")) return "pdf";
  if (/\.(png|jpe?g|gif|webp|svg|bmp)$/.test(name)) return "image";
  if (/\.[a-z0-9]+$/.test(name)) return "text";
  // No recognizable extension at all - fall back to the manually-picked type.
  if (doc.document_type === "PDF") return "pdf";
  if (doc.document_type === "IMG") return "image";
  return "text";
};

export interface DocumentRecord {
  id: string;
  url: string;
  name: string;
  document_type: DocumentType;
  size?: number;
  valid_from: string;
  valid_to?: string;
  at: string;
}

export interface DocumentUploadData {
  file?: File;
  name: string;
  document_type: DocumentType;
  valid_from: string;
  valid_to?: string;
}

type DocStatus = "active" | "expiring" | "expired";

const getDocumentStatus = (validTo?: string): DocStatus => {
  if (!validTo) return "active";
  const expiryDate = parseISO(validTo);
  if (isBefore(endOfDay(expiryDate), new Date())) return "expired";
  if (differenceInDays(expiryDate, new Date()) <= 30) return "expiring";
  return "active";
};

const DocumentStatusBadge = ({ status, validTo }: { status: DocStatus; validTo?: string }) => {
  if (status === "active") {
    return (
      <ToneBadge tone="green">
        <CheckCircle className="size-4 mr-1" />
        Active
      </ToneBadge>
    );
  }
  if (status === "expiring") {
    const days = validTo ? differenceInDays(parseISO(validTo), new Date()) : 0;
    return (
      <ToneBadge tone="yellow">
        <AlertTriangle className="size-4 mr-1" />
        Expires in {days} days
      </ToneBadge>
    );
  }
  return (
    <ToneBadge tone="red">
      <XCircle className="size-4 mr-1" />
      Expired
    </ToneBadge>
  );
};

interface UploadDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpload: (data: DocumentUploadData) => Promise<void>;
}

const UploadDocumentDialog = ({ open, onOpenChange, onUpload }: UploadDocumentDialogProps) => {
  const [name, setName] = useState("");
  const [documentType, setDocumentType] = useState<DocumentType>("PDF");
  const [file, setFile] = useState<File | null>(null);
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setName("");
    setDocumentType("PDF");
    setFile(null);
    setValidFrom("");
    setValidTo("");
  };

  const handleSubmit = async () => {
    if (!name.trim() || !validFrom) return;
    setSaving(true);
    try {
      await onUpload({
        file: file || undefined,
        name: name.trim(),
        document_type: documentType,
        valid_from: new Date(validFrom).toISOString(),
        valid_to: validTo ? new Date(validTo).toISOString() : undefined,
      });
      reset();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus />
          Upload Document
        </Button>
      </DialogTrigger>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Upload New Document</DialogTitle>
          <DialogDescription>Choose a file and give it a name people will recognise.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Document Name" htmlFor="doc-name">
            <Input
              id="doc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter document name"
            />
          </Field>

          <Field label="Document Type" htmlFor="doc-type">
            <Select value={documentType} onValueChange={(v) => setDocumentType(v as DocumentType)}>
              <SelectTrigger id="doc-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PDF">PDF</SelectItem>
                <SelectItem value="DOC">DOC</SelectItem>
                <SelectItem value="DOCX">DOCX</SelectItem>
                <SelectItem value="IMG">Image</SelectItem>
                <SelectItem value="OTHER">Other</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field label="File (Optional)" htmlFor="doc-file">
            <Input id="doc-file" type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Valid From" htmlFor="valid-from">
              <DatePicker id="valid-from" value={validFrom} onChange={setValidFrom} />
            </Field>
            <Field label="Valid To" htmlFor="valid-to">
              <DatePicker id="valid-to" value={validTo} onChange={setValidTo} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || !validFrom} loading={saving}>
            <Upload />
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

interface DocumentsPanelProps {
  title?: string;
  documents: DocumentRecord[];
  /** Only recruiters add files; others open them. */
  canEdit?: boolean;
  onUpload: (data: DocumentUploadData) => Promise<void>;
  // Optional - most entities' generic "attachments" have no delete endpoint
  // at all on the backend. Only provide this where one genuinely exists.
  onDelete?: (documentId: string) => Promise<void>;
}

export const DocumentsPanel = ({
  title = "Documents",
  documents,
  canEdit = true,
  onUpload,
  onDelete,
}: DocumentsPanelProps) => {
  const [search, setSearch] = useState("");
  const [showUpload, setShowUpload] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<
    | { doc: DocumentRecord; kind: "pdf" | "image"; url: string }
    | { doc: DocumentRecord; kind: "text"; text: string; truncated: boolean }
    | { doc: DocumentRecord; kind: "error"; message: string }
    | null
  >(null);
  const confirm = useConfirm();

  const handleOpen = async (doc: DocumentRecord) => {
    setOpeningId(doc.id);
    await openDocument(doc.url);
    setOpeningId(null);
  };

  const handlePreview = async (doc: DocumentRecord) => {
    setPreviewingId(doc.id);
    const kind = getPreviewKind(doc);
    try {
      if (kind === "text") {
        const { text, truncated } = await fetchDocumentPreviewText(doc.url);
        setPreview({ doc, kind: "text", text, truncated });
      } else {
        const url = await resolveDocumentUrl(doc.url);
        if (!url) throw new Error("No URL returned");
        setPreview({ doc, kind, url });
      }
    } catch (err) {
      setPreview({
        doc,
        kind: "error",
        message: getErrorMessage(err, "Preview isn't available for this file."),
      });
    } finally {
      setPreviewingId(null);
    }
  };

  const filteredDocuments = documents.filter((doc) => doc.name.toLowerCase().includes(search.trim().toLowerCase()));

  const statusCounts = {
    active: documents.filter((d) => getDocumentStatus(d.valid_to) === "active").length,
    expiring: documents.filter((d) => getDocumentStatus(d.valid_to) === "expiring").length,
    expired: documents.filter((d) => getDocumentStatus(d.valid_to) === "expired").length,
  };

  const handleUpload = async (data: DocumentUploadData) => {
    try {
      await onUpload(data);
      toast.success("Document uploaded");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't upload document"));
    }
  };

  const handleDelete = async (doc: DocumentRecord) => {
    if (!onDelete) return;
    if (
      !(await confirm({
        title: `Delete "${doc.name}"?`,
        description: "This action cannot be undone.",
        confirmText: "Delete",
        variant: "destructive",
      }))
    )
      return;
    setDeletingId(doc.id);
    try {
      await onDelete(doc.id);
      toast.success("Document deleted");
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't delete document"));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Card className="border-border shadow-sm">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>{title}</CardTitle>
          {canEdit && <UploadDocumentDialog open={showUpload} onOpenChange={setShowUpload} onUpload={handleUpload} />}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t">
          <div className="flex items-center gap-4 text-sm">
            <span className="text-green-600">Active: {statusCounts.active}</span>
            <span className="text-yellow-600">Expiring: {statusCounts.expiring}</span>
            <span className="text-red-600">Expired: {statusCounts.expired}</span>
          </div>
          <SearchInput value={search} onChange={setSearch} placeholder="Search documents..." className="w-56" />
        </div>
      </CardHeader>

      <CardContent>
        <div className="space-y-4">
          {filteredDocuments.length === 0 ? (
            <EmptyState
              compact
              icon={FileText}
              title={search ? "No documents match your search." : "No documents uploaded yet."}
            />
          ) : (
            filteredDocuments.map((doc) => {
              const status = getDocumentStatus(doc.valid_to);
              return (
                <div
                  key={doc.id}
                  className={cn(
                    "border rounded-lg p-4 hover:shadow-md transition-shadow",
                    status === "expired" && "border-red-200 bg-red-50/30",
                    status === "expiring" && "border-yellow-200 bg-yellow-50/30",
                    status === "active" && "border-green-200 bg-green-50/30",
                  )}
                >
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3">
                      <FileText
                        className={cn(
                          "w-8 h-8",
                          status === "expired" && "text-red-600",
                          status === "expiring" && "text-yellow-600",
                          status === "active" && "text-green-600",
                        )}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-foreground">{doc.name}</p>
                          <Badge variant="outline">{doc.document_type}</Badge>
                          <DocumentStatusBadge status={status} validTo={doc.valid_to} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Uploaded {format(parseISO(doc.at), "MMM d, yyyy")}
                          {doc.size ? ` • ${formatFileSize(doc.size)}` : ""}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Valid: {format(parseISO(doc.valid_from), "MMM d, yyyy")}
                          {doc.valid_to ? ` - ${format(parseISO(doc.valid_to), "MMM d, yyyy")}` : " - No expiry"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <IconButton
                        label="View"
                        icon={Eye}
                        onClick={() => handlePreview(doc)}
                        loading={previewingId === doc.id}
                      />
                      <IconButton
                        label="Download"
                        icon={Download}
                        onClick={() => handleOpen(doc)}
                        loading={openingId === doc.id}
                      />
                      {onDelete && (
                        <IconButton
                          label="Delete"
                          icon={Trash2}
                          danger
                          onClick={() => handleDelete(doc)}
                          loading={deletingId === doc.id}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </CardContent>

      {/* Preview Dialog */}
      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle className="truncate">{preview?.doc.name}</DialogTitle>
            <DialogDescription>A preview of the document.</DialogDescription>
          </DialogHeader>
          {preview && (
            <div className="flex flex-col gap-3">
              {preview.kind === "image" ? (
                <img
                  src={preview.url}
                  alt={preview.doc.name}
                  className="max-w-full max-h-[70vh] mx-auto object-contain rounded-md"
                />
              ) : preview.kind === "pdf" ? (
                <iframe title={preview.doc.name} src={preview.url} className="w-full h-[70vh] rounded-md border" />
              ) : preview.kind === "text" ? (
                <>
                  <pre className="w-full h-[70vh] overflow-auto rounded-md border bg-surface p-4 text-sm whitespace-pre-wrap font-mono">
                    {preview.text}
                  </pre>
                  {preview.truncated && (
                    <p className="text-xs text-muted-foreground">
                      This preview is truncated - download the file to see the rest.
                    </p>
                  )}
                </>
              ) : preview.kind === "error" ? (
                <EmptyState compact icon={FileText} title={preview.message} />
              ) : null}
              <DialogFooter>
                <Button variant="outline" onClick={() => handleOpen(preview.doc)}>
                  <ExternalLink />
                  Open in New Tab
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
};
