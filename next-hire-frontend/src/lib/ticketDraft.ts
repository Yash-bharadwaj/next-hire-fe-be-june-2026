import { automationUrls } from "@/lib/automations";
import { formatDateTime } from "@/lib/format";
import type { OutputDetail } from "@/services/automationActivityService";
import type { TicketCategory, TicketPriority } from "@/services/ticketService";

/** What the form of a new ticket starts with. */
export interface TicketDraft {
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
}

/** Travels with the navigation to the tickets page, which opens its form with it. */
export interface TicketState {
  ticket: TicketDraft;
}

/**
 * A ticket about an output that failed. Every recruiter can read a ticket, so
 * it names the numbers and the problem, but not the person or job it was about.
 */
export const ticketAbout = (output: OutputDetail): TicketState => {
  const { number, format, receiver, problem, attempts, run, kind } = output;
  const isExternal = kind === "webhook" || kind === "call";
  const last = attempts.at(-1);
  const lines = [
    `Output ${number} of the event binding "${run.automation.name}" failed.`,
    "",
    problem && `Problem: ${problem.title}.`,
    problem?.detail && `Details: ${problem.detail}`,
    last?.status && `Answer of the receiver: ${last.status}`,
    `Format: ${format}`,
    isExternal && receiver && `Receiver: ${receiver}`,
    run.event?.number && `Event: ${run.event.number} (${run.event_label})`,
    last && `Last attempt: ${formatDateTime(last.at)}, ${attempts.length} so far`,
    `Page: ${window.location.origin}${automationUrls.output(output.id)}`,
  ];
  return {
    ticket: {
      title: `Output ${number} failed${problem ? `: ${problem.title}` : ""}`.slice(0, 200),
      description: lines.filter((line) => typeof line === "string").join("\n"),
      category: isExternal ? "Integration" : "Technical",
      priority: "medium",
    },
  };
};
