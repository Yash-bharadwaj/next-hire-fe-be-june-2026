import type { ProblemCode, RunProblem } from "./types";

interface Explanation {
  /** What happened, after "The receiver" or as a sentence of its own. */
  title: string;
  /** What to do about it. */
  advice: string;
  /** Whether the same message can succeed later without anyone changing something. */
  passes?: boolean;
  /** Not done on purpose, so nothing needs to be fixed. */
  isSkip?: boolean;
}

/** Every way an action can fail, in words for the person who has to fix it. */
export const PROBLEMS: Record<ProblemCode, Explanation> = {
  timeout: {
    title: "The receiver took too long to answer",
    advice: "Nothing to do yet. If it keeps happening, ask the receiver to answer first and do its work afterwards.",
    passes: true,
  },
  unreachable: {
    title: "The receiver could not be reached",
    advice: "Nothing to do yet. If it keeps happening, check that the receiving system is running.",
    passes: true,
  },
  server_error: {
    title: "The receiver had a problem of its own",
    advice: "Nothing to do yet. If it keeps happening, tell the people who run the receiving system.",
    passes: true,
  },
  too_many: {
    title: "The receiver asked us to slow down",
    advice: "Nothing to do. We send it again when the receiver allows it.",
    passes: true,
  },
  unknown_address: {
    title: "The web address does not exist",
    advice: "Check the address in the connection for a typing mistake, then retry.",
  },
  unsafe_address: {
    title: "This address is not on the public internet",
    advice: "Use a public address that starts with https://, then retry.",
  },
  bad_certificate: {
    title: "The receiver's security certificate is not valid",
    advice: "Ask the people who run the receiving system to renew its certificate, then retry.",
  },
  refused_key: {
    title: "The receiver refused our message",
    advice: "The address may be turned off there, or the key in the connection is wrong. Check both, then retry.",
  },
  not_found: {
    title: "The receiver has nothing at this address",
    advice: "Check the address of the connection, and the path of the action if it has one, then retry.",
  },
  gone: {
    title: "The receiver no longer accepts messages here",
    advice: "Create a new webhook in the receiving system and use its address, or turn this event off.",
  },
  moved: {
    title: "The receiver has moved to another address",
    advice: "Put the new address in the connection, then retry.",
  },
  rejected: {
    title: "The receiver did not accept the data",
    advice: "Open the technical details to see what it expected.",
  },
  no_connection: {
    title: "The connection was deleted",
    advice: "Choose another connection for this event.",
  },
  no_operation: {
    title: "The connected system can't do this any more",
    advice: "Someone changed the integration. Choose another action in this event, then retry.",
  },
  value_missing: {
    title: "A value that the system needs is empty or not valid",
    advice: "Nothing was sent. Write another text for it in the event, then retry.",
  },
  sign_in_failed: {
    title: "Signing in at the system didn't work",
    advice: "Check the address for signing in, the client ID and the secret in the connection, then retry.",
  },
  calendar_signed_out: {
    title: "Google no longer lets us into this calendar",
    advice: "Connect it again. Interviews planned in the meantime are added then.",
  },
  not_allowed: {
    title: "The system knows us, but doesn't allow this",
    advice: "Ask whoever runs it to allow this for the key you use, then retry.",
  },
  maybe_arrived: {
    title: "It is not clear whether this arrived",
    advice: "The system gave no proper answer. Look there first, and retry only if it is missing.",
  },
  no_access: {
    title: "You no longer have access to this record",
    advice: "Nothing was sent. Ask to be added to the record again if you need it.",
  },
  no_permission: {
    title: "You don't have the permission that this agent needs",
    advice: "The agent was not asked. Ask to be added to the record, or choose another permission for the agent.",
  },
  turned_off: {
    title: "The event was turned off before this was sent",
    advice: "Turn it on, then retry.",
  },
  no_person: {
    title: "There was nobody to do this for",
    advice: "The person left, or the record has no such person with an email address. Choose someone else, then retry.",
  },
  email_off: {
    title: "Emails are not set up yet",
    advice: "Ask an administrator to set up the app's email account, then retry.",
  },
  email_failed: {
    title: "The email could not be sent",
    advice: "Nothing to do yet. If it keeps happening, check the person's email address.",
    passes: true,
  },
  email_unverified: {
    title: "The email service may not send to this address yet",
    advice:
      "Amazon first sends only to addresses that were confirmed there. Ask an administrator to request sending to everyone, then retry.",
  },
  email_limit: {
    title: "Your events have sent as many emails as they can in one day",
    advice: "Nothing to do. We send it when there is room again.",
    passes: true,
  },
  no_template: {
    title: "The template or agent was deleted",
    advice: "Choose another one for this event, then retry.",
  },
  to_approve: {
    title: "This waits for your yes",
    advice: "Read it, then approve it or say no.",
  },
  details_missing: {
    title: "Some details are missing",
    advice: "Nothing was sent yet. Read it, then send it as it is or say no.",
  },
  declined: {
    title: "You said no",
    advice: "Nothing was done.",
    isSkip: true,
  },
  cancelled: {
    title: "You cancelled this",
    advice: "Nothing was done.",
    isSkip: true,
  },
  opted_out: {
    title: "The candidate doesn't want automatic emails",
    advice: "Nothing was sent. Contact them yourself if it is about their application.",
    isSkip: true,
  },
  night: {
    title: "This waits for the morning",
    advice: "Candidates get no automatic emails at night. You can change that in the event.",
  },
  not_reached: {
    title: "An action before this one was not done",
    advice: "This one needed its answer, so nothing was done.",
    isSkip: true,
  },
  newer: {
    title: "The record changed again before the agent was asked",
    advice: "Nothing to do. The agent answers about the newest version.",
    isSkip: true,
  },
  no_record: {
    title: "There was nothing to change",
    advice: "The record is not there any more, or the trigger came without it.",
    isSkip: true,
  },
  already_so: {
    title: "It already had this value",
    advice: "Nothing had to be changed.",
    isSkip: true,
  },
  already_there: {
    title: "The other system already has this",
    advice: "Nothing was added or changed there.",
    isSkip: true,
  },
  not_possible: {
    title: "This was already closed",
    advice: "Nothing was changed. A submission stays as it is once somebody is hired or rejected.",
    isSkip: true,
  },
  paused: {
    title: "This waits because the connection is paused",
    advice: "The receiving system refused or missed too many messages. Fix the connection and turn it on again.",
  },
  ai_off: {
    title: "AI agents are not set up for your company",
    advice: "Whoever manages AI Models in Settings can add an API key or turn agents on, then retry.",
  },
  ai_key: {
    title: "The AI provider refused your company's API key",
    advice: "Whoever manages AI Models in Settings can replace it, then retry.",
  },
  ai_credit: {
    title: "Your company's account at the AI provider has no credit left",
    advice: "Whoever manages AI Models can add credit at the provider, then retry.",
  },
  ai_model: {
    title: "The AI model of this agent can't be used any more",
    advice: "Choose another model for the agent, or ask whoever manages AI Models in Settings, then retry.",
  },
  ai_search: {
    title: "Your company's AI key can't search the web",
    advice:
      "Google allows that only with billing turned on for the key. Whoever manages AI Models in Settings can do that, or add a key of another provider. Then retry.",
  },
  ai_busy: {
    title: "The AI provider is too busy or can't be reached",
    advice: "Nothing to do yet. We ask again.",
    passes: true,
  },
  ai_budget: {
    title: "The AI limit of your company is reached",
    advice: "We ask again when there is room. Whoever manages AI Models in Settings can raise the limit.",
    passes: true,
  },
  ai_failed: {
    title: "The AI gave no answer",
    advice: "Nothing to do yet. If it keeps happening, make the agent's instructions shorter and clearer.",
    passes: true,
  },
  ai_limit: {
    title: "Your agents have worked as often as they can in one day",
    advice: "Nothing to do. We ask again when there is room.",
    passes: true,
  },
  no_unique_id: {
    title: "The mapping has no unique ID",
    advice: "Choose the unique ID in the source, at the top of the mapping, so that no record is added twice.",
  },
  no_records: {
    title: "The answer had no records that could be read",
    advice: "Open the mapping, get a new example from the system, and check where its records are.",
  },
  nothing_used: {
    title: "The last message had no record that could be used",
    advice: "Open the mapping to see why, and link the fields again if the sender changed them.",
  },
  internal: {
    title: "Something went wrong on our side",
    advice: "Nothing to do yet. If it keeps happening, open a ticket.",
    passes: true,
  },
};

export const canPass = ({ code }: RunProblem) => !!PROBLEMS[code].passes;

export const isSkip = ({ code }: RunProblem) => !!PROBLEMS[code].isSkip;

export const explain = (problem?: RunProblem | null) =>
  problem && {
    code: problem.code,
    title: PROBLEMS[problem.code].title,
    advice: problem.advice ?? PROBLEMS[problem.code].advice,
    detail: problem.detail,
  };
