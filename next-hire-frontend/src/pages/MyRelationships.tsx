import { FilterBar } from "@/components/shared/FilterBar";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { EmptyState } from "@/components/shared/States";
import { IconButton } from "@/components/shared/IconButton";
import { formatDay } from "@/lib/format";
import { PageHeader } from "@/components/shared/PageHeader";
import type { Tone } from "@/lib/status";
import { StatusBadge, ToneBadge } from "@/components/shared/StatusBadge";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, MessageSquare, Phone, Mail, Building2, Star, Plus } from "lucide-react";

const RELATIONSHIP_TYPES = [
  { value: "recruiter", label: "Recruiters" },
  { value: "hiring_manager", label: "Hiring Managers" },
  { value: "vendor", label: "Vendors" },
  { value: "colleague", label: "Colleagues" },
];

export default function MyRelationships() {
  const [searchTerm, setSearchTerm] = useState("");
  const [relationshipType, setRelationshipType] = useState("all");

  const relationships = [
    {
      id: 1,
      name: "Sarah Johnson",
      title: "Senior Recruiter",
      company: "TechCorp Inc",
      type: "recruiter",
      email: "sarah.johnson@techcorp.com",
      phone: "+1 (555) 123-4567",
      lastContact: "2024-01-15",
      status: "active",
      rating: 5,
      notes: "Great recruiter, very responsive and helpful with job matching.",
      connectionDate: "2023-06-15",
      jobsWorkedTogether: 3,
    },
    {
      id: 2,
      name: "Michael Chen",
      title: "Hiring Manager",
      company: "StartupXYZ",
      type: "hiring_manager",
      email: "m.chen@startupxyz.com",
      phone: "+1 (555) 987-6543",
      lastContact: "2024-01-10",
      status: "active",
      rating: 4,
      notes: "Direct hiring manager for frontend positions. Prefers technical discussions.",
      connectionDate: "2023-09-20",
      jobsWorkedTogether: 1,
    },
    {
      id: 3,
      name: "Emily Rodriguez",
      title: "Talent Acquisition Specialist",
      company: "Digital Solutions",
      type: "recruiter",
      email: "emily.r@digitalsolutions.com",
      phone: "+1 (555) 456-7890",
      lastContact: "2024-01-08",
      status: "inactive",
      rating: 3,
      notes: "Good for contract positions but response time can be slow.",
      connectionDate: "2023-03-10",
      jobsWorkedTogether: 2,
    },
    {
      id: 4,
      name: "David Kim",
      title: "Engineering Director",
      company: "Enterprise Corp",
      type: "hiring_manager",
      email: "david.kim@enterprisecorp.com",
      phone: "+1 (555) 321-0987",
      lastContact: "2023-12-20",
      status: "active",
      rating: 5,
      notes: "Former colleague, now in leadership. Great reference for senior roles.",
      connectionDate: "2022-11-05",
      jobsWorkedTogether: 0,
    },
    {
      id: 5,
      name: "Lisa Thompson",
      title: "Vendor Relations Manager",
      company: "Cloud Systems Inc",
      type: "vendor",
      email: "lisa.thompson@cloudsystems.com",
      phone: "+1 (555) 654-3210",
      lastContact: "2024-01-12",
      status: "active",
      rating: 4,
      notes: "Works with multiple vendors for DevOps and cloud positions.",
      connectionDate: "2023-08-15",
      jobsWorkedTogether: 4,
    },
  ];

  const getTypeConfig = (type: string) => {
    const configs = {
      recruiter: { label: "Recruiter", tone: "blue" as Tone },
      hiring_manager: { label: "Hiring Manager", tone: "green" as Tone },
      vendor: { label: "Vendor", tone: "purple" as Tone },
      colleague: { label: "Colleague", tone: "orange" as Tone },
    };
    return configs[type as keyof typeof configs] || { label: type, tone: "gray" as Tone };
  };

  const filteredRelationships = relationships.filter((relationship) => {
    const matchesSearch =
      relationship.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      relationship.company.toLowerCase().includes(searchTerm.toLowerCase()) ||
      relationship.title.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = relationshipType === "all" || relationship.type === relationshipType;
    return matchesSearch && matchesType;
  });

  const renderStars = (rating: number) => {
    return Array.from({ length: 5 }, (_, i) => (
      <Star key={i} className={`w-4 h-4 ${i < rating ? "text-yellow-400 fill-current" : "text-muted-foreground/40"}`} />
    ));
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="My Relationships"
        description="Manage your professional network and connections"
        actions={
          <Button>
            <Plus />
            Add Contact
          </Button>
        }
      />

      {/* Filters */}
      <FilterBar
        search={{ value: searchTerm, onChange: setSearchTerm, placeholder: "Search contacts" }}
        filters={[
          {
            label: "Type",
            allLabel: "All types",
            value: relationshipType,
            onChange: setRelationshipType,
            options: RELATIONSHIP_TYPES,
          },
        ]}
      />

      <Tabs defaultValue="grid">
        <TabsList>
          <TabsTrigger value="grid">Grid View</TabsTrigger>
          <TabsTrigger value="list">List View</TabsTrigger>
        </TabsList>

        <TabsContent value="grid" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRelationships.map((relationship) => {
              const typeConfig = getTypeConfig(relationship.type);
              return (
                <Card key={relationship.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-6">
                    <div className="flex items-center space-x-4 mb-4">
                      <UserAvatar name={relationship.name} size="md" />
                      <div className="flex-1">
                        <h3 className="font-semibold">{relationship.name}</h3>
                        <p className="text-sm text-muted-foreground">{relationship.title}</p>
                        <p className="text-sm text-muted-foreground">{relationship.company}</p>
                      </div>
                    </div>

                    <div className="space-y-2 mb-4">
                      <div className="flex items-center justify-between">
                        <ToneBadge tone={typeConfig.tone}>{typeConfig.label}</ToneBadge>
                        <StatusBadge kind="setup" value={relationship.status} />
                      </div>
                      <div className="flex items-center gap-1">{renderStars(relationship.rating)}</div>
                    </div>

                    <div className="space-y-1 text-sm text-muted-foreground mb-4">
                      <p>Connected: {formatDay(relationship.connectionDate)}</p>
                      <p>Last contact: {formatDay(relationship.lastContact)}</p>
                      <p>Jobs together: {relationship.jobsWorkedTogether}</p>
                    </div>

                    <div className="flex space-x-2">
                      <Button size="sm" variant="outline" className="flex-1">
                        <MessageSquare />
                        Message
                      </Button>
                      <IconButton label="Email" icon={Mail} variant="outline" />
                      <IconButton label="Call" icon={Phone} variant="outline" />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="list" className="space-y-4">
          {filteredRelationships.map((relationship) => {
            const typeConfig = getTypeConfig(relationship.type);
            return (
              <Card key={relationship.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                      <UserAvatar name={relationship.name} size="md" />
                      <div>
                        <h3 className="font-semibold">{relationship.name}</h3>
                        <p className="text-sm text-muted-foreground">{relationship.title}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <Building2 className="size-4 text-muted-foreground/70" />
                          <span className="text-sm text-muted-foreground">{relationship.company}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-6">
                      <div className="text-center">
                        <ToneBadge tone={typeConfig.tone}>{typeConfig.label}</ToneBadge>
                        <div className="flex items-center gap-1 mt-1 justify-center">
                          {renderStars(relationship.rating)}
                        </div>
                      </div>

                      <div className="text-center">
                        <StatusBadge kind="setup" value={relationship.status} />
                        <p className="text-xs text-muted-foreground mt-1">{relationship.jobsWorkedTogether} jobs</p>
                      </div>

                      <div className="text-center">
                        <p className="text-sm text-muted-foreground">Last Contact</p>
                        <p className="text-xs text-muted-foreground">{formatDay(relationship.lastContact)}</p>
                      </div>

                      <div className="flex space-x-2">
                        <Button size="sm" variant="outline">
                          <MessageSquare />
                          Message
                        </Button>
                        <IconButton label="Email" icon={Mail} variant="outline" />
                        <IconButton label="Call" icon={Phone} variant="outline" />
                      </div>
                    </div>
                  </div>

                  {relationship.notes && (
                    <div className="mt-4 p-3 bg-surface rounded-lg">
                      <p className="text-sm text-foreground/80">{relationship.notes}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>
      </Tabs>

      {filteredRelationships.length === 0 && (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={Users}
              title="No contacts found"
              description="Try adjusting your search or add new professional contacts."
              action={
                <Button>
                  <Plus />
                  Add first contact
                </Button>
              }
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
