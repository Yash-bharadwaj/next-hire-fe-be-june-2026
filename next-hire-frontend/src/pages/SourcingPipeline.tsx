import { SearchInput } from "@/components/shared/SearchInput";
import { StatCardGrid } from "@/components/shared/StatCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { showNotAvailableYet } from "@/lib/bulk";
import { KanbanColumn } from "@/components/KanbanColumn";
import { Filter, Plus, Users, TrendingUp, Clock, Award } from "lucide-react";

interface Candidate {
  id: number;
  name: string;
  email: string;
  phone?: string;
  score: number;
  experience: string;
  location: string;
  notes?: string;
  lastContact?: string;
}

const SourcingPipeline = () => {
  const [searchTerm, setSearchTerm] = useState("");

  // Sample candidate data
  const [candidates, setCandidates] = useState<Record<string, Candidate[]>>({
    sourced: [
      {
        id: 1,
        name: "Sarah Johnson",
        email: "sarah.johnson@email.com",
        phone: "+1 (555) 123-4567",
        score: 92,
        experience: "5+ years React Developer",
        location: "San Francisco, CA",
        notes: "Strong technical background, looking for remote work",
        lastContact: "2 days ago",
      },
      {
        id: 2,
        name: "Michael Chen",
        email: "michael.chen@email.com",
        score: 88,
        experience: "3+ years Full Stack Developer",
        location: "New York, NY",
        notes: "Open to relocation, excellent communication skills",
      },
      {
        id: 3,
        name: "Emily Rodriguez",
        email: "emily.rodriguez@email.com",
        phone: "+1 (555) 987-6543",
        score: 85,
        experience: "4+ years Frontend Developer",
        location: "Austin, TX",
        lastContact: "1 week ago",
      },
    ],
    screening: [
      {
        id: 4,
        name: "David Kim",
        email: "david.kim@email.com",
        score: 90,
        experience: "6+ years Senior Developer",
        location: "Seattle, WA",
        notes: "Completed initial phone screening, very interested",
        lastContact: "Yesterday",
      },
      {
        id: 5,
        name: "Lisa Thompson",
        email: "lisa.thompson@email.com",
        phone: "+1 (555) 456-7890",
        score: 87,
        experience: "4+ years React/Node Developer",
        location: "Denver, CO",
        notes: "Technical assessment scheduled for next week",
      },
    ],
    submitted: [
      {
        id: 6,
        name: "Alex Johnson",
        email: "alex.johnson@email.com",
        score: 94,
        experience: "7+ years Lead Developer",
        location: "Boston, MA",
        notes: "Submitted to TechCorp for Senior React position",
        lastContact: "3 days ago",
      },
    ],
    interview: [
      {
        id: 7,
        name: "Jennifer Lee",
        email: "jennifer.lee@email.com",
        phone: "+1 (555) 321-0987",
        score: 91,
        experience: "5+ years Frontend Lead",
        location: "Los Angeles, CA",
        notes: "First interview scheduled for Friday 2PM",
        lastContact: "Today",
      },
    ],
    offer: [
      {
        id: 8,
        name: "Robert Wilson",
        email: "robert.wilson@email.com",
        score: 96,
        experience: "8+ years Senior Engineer",
        location: "Chicago, IL",
        notes: "Offer extended, awaiting response",
        lastContact: "2 hours ago",
      },
    ],
  });

  const stages = [
    {
      id: "sourced",
      title: "Sourced",
      color: "bg-surface",
      count: candidates.sourced.length,
    },
    {
      id: "screening",
      title: "Screening",
      color: "bg-blue-50",
      count: candidates.screening.length,
    },
    {
      id: "submitted",
      title: "Client Submitted",
      color: "bg-purple-50",
      count: candidates.submitted.length,
    },
    {
      id: "interview",
      title: "Interview",
      color: "bg-yellow-50",
      count: candidates.interview.length,
    },
    {
      id: "offer",
      title: "Offer",
      color: "bg-green-50",
      count: candidates.offer.length,
    },
  ];

  const handleMoveCandidate = (candidateId: number, newStage: string) => {
    setCandidates((prevCandidates) => {
      const newCandidates = { ...prevCandidates };

      // Find and remove candidate from current stage
      let candidateToMove: Candidate | null = null;
      for (const [stageKey, stageCandidates] of Object.entries(newCandidates)) {
        const candidateIndex = stageCandidates.findIndex((c) => c.id === candidateId);
        if (candidateIndex !== -1) {
          candidateToMove = stageCandidates[candidateIndex];
          newCandidates[stageKey] = stageCandidates.filter((c) => c.id !== candidateId);
          break;
        }
      }

      // Add candidate to new stage
      if (candidateToMove && newCandidates[newStage]) {
        newCandidates[newStage] = [...newCandidates[newStage], candidateToMove];
      }

      return newCandidates;
    });
  };

  // Filter candidates based on search term
  const filteredCandidates = Object.fromEntries(
    Object.entries(candidates).map(([stage, stageCandidates]) => [
      stage,
      stageCandidates.filter(
        (candidate) =>
          candidate.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          candidate.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
          candidate.experience.toLowerCase().includes(searchTerm.toLowerCase()) ||
          candidate.location.toLowerCase().includes(searchTerm.toLowerCase()),
      ),
    ]),
  );

  const totalCandidates = Object.values(candidates).reduce((sum, stage) => sum + stage.length, 0);
  const avgScore = Math.round(
    Object.values(candidates)
      .flat()
      .reduce((sum, candidate) => sum + candidate.score, 0) / totalCandidates,
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="Sourcing Funnel"
        description="Manage candidates through your recruitment funnel"
        actions={
          <>
            <Button variant="outline" size="sm">
              <Filter />
              Filters
            </Button>
            <Button>
              <Plus />
              Add Candidate
            </Button>
          </>
        }
      />

      {/* Pipeline Metrics */}
      <StatCardGrid
        cards={[
          { title: "Total Candidates", value: totalCandidates, icon: Users, tone: "blue" },
          { title: "Avg Score", value: `${avgScore}%`, icon: TrendingUp, tone: "green" },
          {
            title: "In Process",
            value: candidates.screening.length + candidates.submitted.length + candidates.interview.length,
            icon: Clock,
            tone: "amber",
          },
          { title: "Offers", value: candidates.offer.length, icon: Award, tone: "purple" },
        ]}
      />

      {/* Search and Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <SearchInput
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Search candidates..."
              className="flex-1 max-w-md"
            />
            <Badge variant="outline" className="text-sm">
              {Object.values(filteredCandidates).reduce((sum, stage) => sum + stage.length, 0)} candidates
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Funnel Columns */}
      <div className="flex gap-6 overflow-x-auto pb-4">
        {stages.map((stage) => (
          <KanbanColumn
            key={stage.id}
            id={stage.id}
            title={stage.title}
            count={filteredCandidates[stage.id]?.length || 0}
            color={stage.color}
            candidates={filteredCandidates[stage.id] || []}
            onAddCandidate={showNotAvailableYet}
            onMoveCandidate={handleMoveCandidate}
          />
        ))}
      </div>
    </div>
  );
};

export default SourcingPipeline;
