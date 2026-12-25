import { FilterSelect } from "@/components/shared/FilterBar";
import { Field } from "@/components/shared/Field";
import { EmptyState } from "@/components/shared/States";
import { IconButton } from "@/components/shared/IconButton";
import { SearchInput } from "@/components/shared/SearchInput";
import { PageHeader } from "@/components/shared/PageHeader";
import { RowActionsTrigger } from "@/components/ActionsMenuTrigger";
import { useState } from "react";
import { toast } from "sonner";
import { showNotAvailableYet } from "@/lib/bulk";
import { SoonMenuItem } from "@/components/SoonMenuItem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Mail,
  Plus,
  Send,
  Reply,
  Forward,
  Star,
  Archive,
  Trash2,
  RefreshCw,
  Download,
  Paperclip,
  Flag,
  Pencil,
  FileText,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";

const EMAIL_LABELS = [
  { value: "candidate", label: "Candidate" },
  { value: "client", label: "Client" },
  { value: "interview", label: "Interview" },
  { value: "offer", label: "Offer" },
  { value: "important", label: "Important" },
];

// Mock email data
const emailData = [
  {
    id: "1",
    from: "jack.collins@email.com",
    to: ["hr@company.com"],
    cc: [],
    bcc: [],
    subject: "Thank you for the interview opportunity",
    body: "Dear Hiring Team,\n\nThank you for taking the time to interview me for the Senior React Developer position. I was very impressed with the team and the company culture.\n\nI look forward to hearing from you regarding the next steps.\n\nBest regards,\nJack Collins",
    timestamp: "2024-07-07T10:30:00",
    isRead: true,
    isStarred: false,
    hasAttachments: false,
    folder: "inbox",
    labels: ["candidate", "interview"],
    priority: "normal",
    type: "received",
    candidateId: "1",
    jobId: "1",
  },
  {
    id: "2",
    from: "hr@company.com",
    to: ["sarah.johnson@email.com"],
    cc: ["mike.rodriguez@company.com"],
    bcc: [],
    subject: "Interview Invitation - Product Manager Position",
    body: "Dear Sarah,\n\nWe are pleased to invite you for an interview for the Product Manager position at our company.\n\nInterview Details:\nDate: July 8, 2024\nTime: 2:00 PM EST\nLocation: Conference Room B\n\nPlease confirm your attendance.\n\nBest regards,\nHR Team",
    timestamp: "2024-07-06T14:15:00",
    isRead: true,
    isStarred: true,
    hasAttachments: false,
    folder: "sent",
    labels: ["interview", "important"],
    priority: "high",
    type: "sent",
    candidateId: "2",
    jobId: "2",
  },
  {
    id: "3",
    from: "alex.chen@email.com",
    to: ["hr@company.com"],
    cc: [],
    bcc: [],
    subject: "Portfolio and Design Samples - UX Designer Application",
    body: "Hello,\n\nAttached you will find my portfolio and design samples for the UX Designer position.\n\nI have included:\n- Portfolio PDF\n- Case study examples\n- Design process documentation\n\nPlease let me know if you need any additional information.\n\nBest,\nAlex Chen",
    timestamp: "2024-07-05T09:45:00",
    isRead: false,
    isStarred: false,
    hasAttachments: true,
    folder: "inbox",
    labels: ["candidate", "portfolio"],
    priority: "normal",
    type: "received",
    candidateId: "3",
    jobId: "3",
  },
  {
    id: "4",
    from: "maria.garcia@email.com",
    to: ["hr@company.com"],
    cc: [],
    bcc: [],
    subject: "Accepting the Data Scientist Position Offer",
    body: "Dear Team,\n\nI am delighted to accept the offer for the Data Scientist position. Thank you for this wonderful opportunity.\n\nI understand my start date is July 15, 2024, and I am excited to join the team.\n\nLooking forward to contributing to the company's success.\n\nWarm regards,\nMaria Garcia",
    timestamp: "2024-07-04T16:20:00",
    isRead: true,
    isStarred: true,
    hasAttachments: false,
    folder: "inbox",
    labels: ["offer", "accepted"],
    priority: "high",
    type: "received",
    candidateId: "4",
    jobId: "4",
  },
  {
    id: "5",
    from: "hr@company.com",
    to: ["john.smith@techcorp.com"],
    cc: [],
    bcc: [],
    subject: "Weekly Recruitment Update - July 1st Week",
    body: "Dear John,\n\nHere's our weekly recruitment update:\n\n- 5 new candidates submitted\n- 3 interviews scheduled\n- 1 offer extended\n- 2 positions filled\n\nDetailed report is attached.\n\nBest regards,\nRecruitment Team",
    timestamp: "2024-07-03T11:00:00",
    isRead: true,
    isStarred: false,
    hasAttachments: true,
    folder: "sent",
    labels: ["client", "report"],
    priority: "normal",
    type: "sent",
    clientId: "1",
  },
  {
    id: "6",
    from: "noreply@jobboard.com",
    to: ["hr@company.com"],
    cc: [],
    bcc: [],
    subject: "New Application Received - Software Engineer",
    body: "A new application has been received for the Software Engineer position.\n\nCandidate: David Kim\nExperience: 7 years\nSkills: React, Node.js, Python\n\nView application: [Link]\n\nJobBoard Team",
    timestamp: "2024-07-02T08:30:00",
    isRead: false,
    isStarred: false,
    hasAttachments: false,
    folder: "inbox",
    labels: ["application", "jobboard"],
    priority: "normal",
    type: "received",
  },
];

// Email templates
const emailTemplates = [
  {
    id: "1",
    name: "Interview Invitation",
    subject: "Interview Invitation - {{position}} Position",
    body: "Dear {{candidateName}},\n\nWe are pleased to invite you for an interview for the {{position}} position at our company.\n\nInterview Details:\nDate: {{date}}\nTime: {{time}}\nLocation: {{location}}\n\nPlease confirm your attendance.\n\nBest regards,\n{{senderName}}",
  },
  {
    id: "2",
    name: "Interview Follow-up",
    subject: "Thank you for your interview - {{position}}",
    body: "Dear {{candidateName}},\n\nThank you for taking the time to interview with us for the {{position}} position.\n\nWe were impressed with your background and experience. We will be in touch with you regarding the next steps within the next few days.\n\nBest regards,\n{{senderName}}",
  },
  {
    id: "3",
    name: "Job Offer",
    subject: "Job Offer - {{position}} Position",
    body: "Dear {{candidateName}},\n\nWe are delighted to offer you the position of {{position}} at our company.\n\nPosition Details:\n- Start Date: {{startDate}}\n- Salary: {{salary}}\n- Benefits: {{benefits}}\n\nPlease review the attached offer letter and let us know your decision by {{responseDate}}.\n\nCongratulations!\n\n{{senderName}}",
  },
  {
    id: "4",
    name: "Application Rejection",
    subject: "Update on your application - {{position}}",
    body: "Dear {{candidateName}},\n\nThank you for your interest in the {{position}} position at our company.\n\nAfter careful consideration, we have decided to move forward with other candidates whose experience more closely matches our current needs.\n\nWe encourage you to apply for future opportunities that match your background.\n\nBest regards,\n{{senderName}}",
  },
];

type SampleEmail = (typeof emailData)[number];
type EmailTemplate = (typeof emailTemplates)[number];

const EmailCenter = () => {
  const [activeTab, setActiveTab] = useState("inbox");
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<SampleEmail | null>(null);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterLabel, setFilterLabel] = useState("all");
  const [isTemplateDialogOpen, setIsTemplateDialogOpen] = useState(false);

  // Compose email state
  const [composeEmail, setComposeEmail] = useState({
    to: "",
    cc: "",
    bcc: "",
    subject: "",
    body: "",
    template: "",
  });

  const [emails, setEmails] = useState(emailData);
  const filteredEmails = emails.filter((email) => {
    const matchesSearch =
      email.subject.toLowerCase().includes(searchTerm.toLowerCase()) ||
      email.from.toLowerCase().includes(searchTerm.toLowerCase()) ||
      email.body.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesLabel = filterLabel === "all" || email.labels.includes(filterLabel);

    const matchesTab =
      activeTab === "inbox"
        ? email.folder === "inbox"
        : activeTab === "sent"
          ? email.folder === "sent"
          : activeTab === "starred"
            ? email.isStarred
            : activeTab === "archived"
              ? email.folder === "archived"
              : true;

    return matchesSearch && matchesLabel && matchesTab;
  });

  const unreadCount = emails.filter((email) => !email.isRead && email.folder === "inbox").length;
  const starredCount = emails.filter((email) => email.isStarred).length;

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "high":
        return "text-destructive";
      case "normal":
        return "text-muted-foreground";
      case "low":
        return "text-green-600";
      default:
        return "text-muted-foreground";
    }
  };

  const handleEmailSelect = (emailId: string) => {
    setSelectedEmails((prev) => (prev.includes(emailId) ? prev.filter((id) => id !== emailId) : [...prev, emailId]));
  };

  const handleSelectAll = () => {
    if (selectedEmails.length === filteredEmails.length) {
      setSelectedEmails([]);
    } else {
      setSelectedEmails(filteredEmails.map((email) => email.id));
    }
  };

  const handleEmailClick = (email: SampleEmail) => {
    setSelectedEmail(email);
    // Mark as read
    if (!email.isRead) {
      email.isRead = true;
    }
  };

  const handleComposeEmail = () => {
    const { to, cc, bcc, subject, body } = composeEmail;
    if (!to.trim()) {
      toast.error("Add at least one recipient");
      return;
    }
    // The app can't send this itself yet, so it goes out from the person's own mail app.
    const fields = Object.entries({ cc, bcc, subject, body })
      .filter(([, value]) => value.trim())
      .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
      .join("&");
    window.location.href = `mailto:${encodeURIComponent(to)}?${fields}`;
    setIsComposeOpen(false);
    setComposeEmail({
      to: "",
      cc: "",
      bcc: "",
      subject: "",
      body: "",
      template: "",
    });
  };

  const handleUseTemplate = (template: EmailTemplate) => {
    setComposeEmail((prev) => ({
      ...prev,
      subject: template.subject,
      body: template.body,
      template: template.id,
    }));
    setIsTemplateDialogOpen(false);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Email Center"
        description="Manage candidate communications and email templates"
        actions={
          <>
            <SearchInput value={searchTerm} onChange={setSearchTerm} placeholder="Search emails..." className="w-64" />
            <FilterSelect
              label="Label"
              allLabel="All labels"
              value={filterLabel}
              onChange={setFilterLabel}
              options={EMAIL_LABELS}
            />
            <Button onClick={() => setIsTemplateDialogOpen(true)} variant="outline">
              <FileText />
              Templates
            </Button>
            <Button onClick={() => setIsComposeOpen(true)}>
              <Plus />
              Compose
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Email Sidebar */}
        <div className="space-y-4">
          {/* Quick Stats */}
          <Card className="card-gradient border-primary/20 shadow-lg card-hover">
            <CardHeader className="pb-4">
              <CardTitle>Email Stats</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Unread</span>
                <Badge className="bg-destructive/10 text-destructive border-destructive/20">{unreadCount}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Starred</span>
                <Badge className="bg-accent text-accent-foreground border-accent/30">{starredCount}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Total</span>
                <Badge className="bg-muted text-muted-foreground border-border">{emails.length}</Badge>
              </div>
            </CardContent>
          </Card>

          {/* Folders */}
          <Card className="card-gradient border-green-200/50 shadow-lg card-hover">
            <CardHeader className="pb-4">
              <CardTitle>Folders</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <button
                onClick={() => setActiveTab("inbox")}
                className={cn(
                  "w-full flex items-center justify-between p-2 rounded-lg text-left hover:bg-accent transition-colors duration-200",
                  activeTab === "inbox" && "bg-primary/10 text-primary",
                )}
              >
                <div className="flex items-center gap-2">
                  <Mail className="size-4" />
                  <span className="text-sm">Inbox</span>
                </div>
                {unreadCount > 0 && (
                  <Badge className="bg-destructive/10 text-destructive border-destructive/20">{unreadCount}</Badge>
                )}
              </button>

              <button
                onClick={() => setActiveTab("sent")}
                className={cn(
                  "w-full flex items-center gap-2 p-2 rounded-lg text-left hover:bg-accent transition-colors duration-200",
                  activeTab === "sent" && "bg-primary/10 text-primary",
                )}
              >
                <Send className="size-4" />
                <span className="text-sm">Sent</span>
              </button>

              <button
                onClick={() => setActiveTab("starred")}
                className={cn(
                  "w-full flex items-center justify-between p-2 rounded-lg text-left hover:bg-accent transition-colors duration-200",
                  activeTab === "starred" && "bg-primary/10 text-primary",
                )}
              >
                <div className="flex items-center gap-2">
                  <Star className="size-4" />
                  <span className="text-sm">Starred</span>
                </div>
                {starredCount > 0 && (
                  <Badge className="bg-accent text-accent-foreground border-accent/30">{starredCount}</Badge>
                )}
              </button>

              <button
                onClick={() => setActiveTab("archived")}
                className={cn(
                  "w-full flex items-center gap-2 p-2 rounded-lg text-left hover:bg-accent transition-colors duration-200",
                  activeTab === "archived" && "bg-primary/10 text-primary",
                )}
              >
                <Archive className="size-4" />
                <span className="text-sm">Archived</span>
              </button>
            </CardContent>
          </Card>
        </div>

        {/* Email List */}
        <div className="lg:col-span-2">
          <Card className="card-gradient border-border/50 shadow-lg">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <Checkbox
                    aria-label="Select all emails"
                    checked={selectedEmails.length === filteredEmails.length && filteredEmails.length > 0}
                    onCheckedChange={handleSelectAll}
                  />
                  <h2 className="text-lg font-semibold capitalize font-roboto-slab">{activeTab}</h2>
                  <Badge className="bg-muted text-muted-foreground border-border">{filteredEmails.length}</Badge>
                </div>

                {selectedEmails.length > 0 && (
                  <div className="flex items-center gap-2">
                    <IconButton
                      label="Archive"
                      icon={Archive}
                      size="icon"
                      variant="outline"
                      onClick={showNotAvailableYet}
                    />
                    <IconButton label="Delete" icon={Trash2} danger variant="outline" onClick={showNotAvailableYet} />
                    <IconButton label="Star" icon={Star} size="icon" variant="outline" onClick={showNotAvailableYet} />
                  </div>
                )}

                <IconButton label="Refresh" icon={RefreshCw} variant="outline" />
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <div className="max-h-96 overflow-y-auto">
                {filteredEmails.length === 0 ? (
                  <EmptyState
                    icon={Mail}
                    title="No emails found"
                    description={
                      searchTerm || filterLabel !== "all"
                        ? "Try adjusting your search or filter criteria."
                        : "Your inbox is empty."
                    }
                  />
                ) : (
                  filteredEmails.map((email) => (
                    <div
                      key={email.id}
                      onClick={() => handleEmailClick(email)}
                      className={cn(
                        "flex items-center gap-3 p-4 border-b border-border hover:bg-accent cursor-pointer transition-colors duration-200",
                        !email.isRead && "bg-primary/5",
                        selectedEmail?.id === email.id && "bg-primary/10",
                      )}
                    >
                      <Checkbox
                        aria-label={`Select "${email.subject}"`}
                        checked={selectedEmails.includes(email.id)}
                        onCheckedChange={() => handleEmailSelect(email.id)}
                        onClick={(e) => e.stopPropagation()}
                      />

                      <IconButton
                        label={email.isStarred ? "Remove star" : "Add star"}
                        icon={Star}
                        iconClassName={email.isStarred ? "fill-amber-400 text-amber-500" : undefined}
                        size="icon-xs"
                        onClick={(event) => {
                          event.stopPropagation();
                          setEmails((current) =>
                            current.map((item) =>
                              item.id === email.id ? { ...item, isStarred: !item.isStarred } : item,
                            ),
                          );
                        }}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span
                            className={cn(
                              "text-sm truncate ",
                              !email.isRead ? "font-semibold text-foreground" : "text-muted-foreground",
                            )}
                          >
                            {email.type === "sent" ? `To: ${email.to.join(", ")}` : email.from}
                          </span>

                          {email.hasAttachments && <Paperclip className="size-4 text-muted-foreground" />}

                          <Flag className={cn("w-3 h-3", getPriorityColor(email.priority))} />

                          {email.labels.map((label) => (
                            <Badge key={label} className="bg-muted text-muted-foreground border-border">
                              {label}
                            </Badge>
                          ))}
                        </div>

                        <p
                          className={cn(
                            "text-sm truncate mb-1 ",
                            !email.isRead ? "font-medium text-foreground" : "text-muted-foreground",
                          )}
                        >
                          {email.subject}
                        </p>

                        <p className="text-xs text-muted-foreground truncate">{email.body.substring(0, 100)}...</p>
                      </div>

                      <div className="text-xs text-muted-foreground text-right">
                        {format(parseISO(email.timestamp), "MMM d")}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Email Details */}
        <div>
          {selectedEmail ? (
            <Card className="card-gradient border-secondary/50 shadow-lg card-hover">
              <CardHeader className="pb-4">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h3 className="font-semibold text-foreground mb-2 font-roboto-slab">{selectedEmail.subject}</h3>
                    <div className="space-y-1 text-sm text-muted-foreground">
                      <p>
                        <strong>From:</strong> {selectedEmail.from}
                      </p>
                      <p>
                        <strong>To:</strong> {selectedEmail.to.join(", ")}
                      </p>
                      {selectedEmail.cc.length > 0 && (
                        <p>
                          <strong>CC:</strong> {selectedEmail.cc.join(", ")}
                        </p>
                      )}
                      <p>
                        <strong>Date:</strong> {format(parseISO(selectedEmail.timestamp), "MMM d, yyyy 'at' h:mm a")}
                      </p>
                    </div>
                  </div>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <RowActionsTrigger />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <SoonMenuItem icon={Reply} label="Reply" />
                      <SoonMenuItem icon={Forward} label="Forward" />
                      <SoonMenuItem icon={Star} label="Star" />
                      <SoonMenuItem icon={Archive} label="Archive" />
                      <DropdownMenuSeparator />
                      <SoonMenuItem icon={Trash2} label="Delete" />
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>

              <CardContent>
                <div className="prose prose-sm max-w-none">
                  <div className="whitespace-pre-wrap text-sm text-foreground">{selectedEmail.body}</div>
                </div>

                {selectedEmail.hasAttachments && (
                  <div className="mt-4 p-3 nav-card-gradient rounded-lg border border-border/50">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Paperclip className="size-4" />
                      <span>Attachments (2)</span>
                    </div>
                    <div className="mt-2 space-y-2">
                      <div className="flex items-center justify-between p-2 bg-card rounded border border-border">
                        <span className="text-sm">portfolio.pdf</span>
                        <IconButton label="Download" icon={Download} />
                      </div>
                      <div className="flex items-center justify-between p-2 bg-card rounded border border-border">
                        <span className="text-sm">resume.pdf</span>
                        <IconButton label="Download" icon={Download} />
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 mt-4">
                  <Button size="sm">
                    <Reply />
                    Reply
                  </Button>
                  <Button size="sm" variant="outline">
                    <Forward />
                    Forward
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="card-gradient border-border/50 shadow-lg">
              <CardContent className="p-0">
                <EmptyState
                  icon={Mail}
                  title="Select an email"
                  description="Choose an email from the list to view its contents"
                />
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Compose Email Dialog */}
      <Dialog open={isComposeOpen} onOpenChange={setIsComposeOpen}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle className="font-roboto-slab">Compose Email</DialogTitle>
            <DialogDescription>Send a new email to candidates, clients, or team members</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="To">
                <Input
                  value={composeEmail.to}
                  onChange={(e) => setComposeEmail({ ...composeEmail, to: e.target.value })}
                  placeholder="recipient@email.com"
                />
              </Field>

              <Field label="Template">
                <Select
                  value={composeEmail.template}
                  onValueChange={(value) => {
                    const template = emailTemplates.find((t) => t.id === value);
                    if (template) handleUseTemplate(template);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose template" />
                  </SelectTrigger>
                  <SelectContent>
                    {emailTemplates.map((template) => (
                      <SelectItem key={template.id} value={template.id}>
                        {template.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="CC">
                <Input
                  value={composeEmail.cc}
                  onChange={(e) => setComposeEmail({ ...composeEmail, cc: e.target.value })}
                  placeholder="cc@email.com"
                />
              </Field>

              <Field label="BCC">
                <Input
                  value={composeEmail.bcc}
                  onChange={(e) => setComposeEmail({ ...composeEmail, bcc: e.target.value })}
                  placeholder="bcc@email.com"
                />
              </Field>
            </div>

            <Field label="Subject">
              <Input
                value={composeEmail.subject}
                onChange={(e) => setComposeEmail({ ...composeEmail, subject: e.target.value })}
                placeholder="Email subject"
              />
            </Field>

            <Field
              label="Message"
              labelAction={
                <Button variant="ghost" size="sm" onClick={showNotAvailableYet}>
                  <Pencil />
                  Write with AI
                </Button>
              }
            >
              <Textarea
                value={composeEmail.body}
                onChange={(e) => setComposeEmail({ ...composeEmail, body: e.target.value })}
                placeholder="Type your message here..."
                rows={12}
              />
            </Field>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsComposeOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleComposeEmail}>
              <Send />
              Send Email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Email Templates Dialog */}
      <Dialog open={isTemplateDialogOpen} onOpenChange={setIsTemplateDialogOpen}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle className="font-roboto-slab">Email Templates</DialogTitle>
            <DialogDescription>Choose from pre-made templates to speed up your email composition</DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-96 overflow-y-auto">
            {emailTemplates.map((template) => (
              <Card
                key={template.id}
                className="nav-card-gradient border-border/50 hover:shadow-md transition-all duration-200 cursor-pointer card-hover"
                onClick={() => handleUseTemplate(template)}
              >
                <CardHeader className="pb-3">
                  <CardTitle>{template.name}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground mb-2">
                    <strong>Subject:</strong> {template.subject}
                  </p>
                  <p className="text-sm text-muted-foreground line-clamp-3">{template.body.substring(0, 150)}...</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsTemplateDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default EmailCenter;
