import type { Operation, OperationField, ProblemCode, SignIn } from "./types";

/**
 * What the app can be connected to. The Integrations page draws its cards,
 * filters, forms and tests from this list, so a new system is added here and
 * nowhere in the app itself.
 */
export interface Integration {
  key: string;
  name: string;
  category: (typeof INTEGRATION_CATEGORIES)[number]["key"];
  /** How the card looks: a name that the app knows an icon for, and a colour. */
  icon: string;
  tone: "orange" | "purple" | "red" | "blue" | "green" | "gray";
  description: string;
  /**
   * How it is connected: by pasting an address that receives our messages, by a
   * mapping that gives the other system an address of ours, by signing in there
   * with an account of one's own, or on the server by whoever runs the app.
   */
  by: "address" | "mapping" | "account" | "link" | "server";
  /** What to do in the other system, in order. */
  steps: string[];
  /** Where the other system explains this itself, for when its pages have changed since. */
  guide?: string;
  /** A page there that does the first steps by itself. */
  start?: { label: string; url: string };
  address?: {
    label: string;
    placeholder: string;
    /** The only hosts that can be right. Left out when it can be anywhere. */
    host?: RegExp;
    /** What else has to be in it. */
    path?: RegExp;
    /** The same for everyone, so nobody has to type it. */
    fixed?: string;
  };
  /** The one way in that it has. Left out: the person chooses. */
  sign_in?: { type: SignIn["type"]; username_label?: string; secret_label?: string };
  /** What it can do. Left out for one that takes our messages as they are, and for people's own. */
  operations?: Operation[];
  /** Whether the other system can check our signature, so that the person needs the signing secret. */
  checks_signature?: boolean;
  /** What its refusals mean, the first that fits. Left out: what the status usually means. */
  refusals?: Refusal[];
  /** What happens when someone presses Check, said before they do. */
  test?: string;
}

/** An answer of a system that says no, and what the person can do about it there. */
export interface Refusal {
  status: number;
  /** Also has to be in the answer. */
  says?: RegExp;
  code: ProblemCode;
  advice: string;
}

export const INTEGRATION_CATEGORIES = [
  { key: "own", label: "Custom Integrations" },
  { key: "calendar", label: "Calendars and Meetings" },
  { key: "messages", label: "Messages" },
  { key: "automation", label: "Workflow Tools" },
  { key: "crm", label: "Customers and Contacts" },
  { key: "data", label: "Data and Your Own Systems" },
  { key: "service", label: "Built Into the App" },
] as const;

const SENDS_ONE = "Sends a message to this address now.";

/** A message, with the link to the record as people paste it. */
const message = (name: string, more: Partial<OperationField> = {}): OperationField => ({
  key: "message",
  in: "body",
  name,
  label: "Message",
  type: "text",
  required: true,
  long: true,
  ...more,
});

const contact = (name: string, label: string, required?: true): OperationField => ({
  key: name,
  in: "body",
  name: `properties.${name}`,
  label,
  type: "text",
  ...(required && { required }),
});

const NEW_SLACK_ADDRESS =
  "The webhook or its channel was removed in Slack. Add a new webhook there, and put its address in the connection.";

const HUBSPOT_CONTACTS = "/crm/objects/2026-09/contacts";
const HUBSPOT_FIELDS = [
  contact("email", "Email", true),
  contact("firstname", "First name"),
  contact("lastname", "Last name"),
  contact("phone", "Phone"),
  contact("jobtitle", "Job title"),
  contact("company", "Company"),
];

/** People sign in to it at Google. */
export const GOOGLE_CALENDAR = "google-calendar";

/** A private address that calendars read. */
export const CALENDAR_LINK = "calendar-link";

/** The one that people describe themselves. */
export const OWN = "own";

/** Fills in the form for a new Slack app, which can only post in the channel that the person chooses. */
const SLACK_APP = `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(
  JSON.stringify({
    display_information: {
      name: "The Next Hire",
      description: "Hiring updates from The Next Hire",
      background_color: "#457a65",
    },
    features: { bot_user: { display_name: "The Next Hire", always_online: false } },
    oauth_config: { scopes: { bot: ["incoming-webhook"] } },
  }),
)}`;

export const INTEGRATIONS: Integration[] = [
  {
    key: OWN,
    name: "Custom Integration",
    category: "own",
    icon: "plug",
    tone: "green",
    description:
      "Any system with an API. Say where it is, how to sign in and what it can do, then check that it works.",
    by: "address",
    steps: [],
    address: { label: "Address of the System", placeholder: "https://api.example.com/v1" },
    test: "Runs the action in the other system with the values you enter here.",
  },
  {
    key: "slack",
    name: "Slack",
    category: "messages",
    icon: "hash",
    tone: "purple",
    description: "Post in a channel when something happens here.",
    by: "address",
    steps: [
      'Open Slack with the button below, choose your workspace, and press "Next" and "Create and Install".',
      'Choose the channel and press "Allow".',
      'Press "Go to App Settings", open "Incoming Webhooks", copy the address, and paste it here. Each channel has its own address.',
    ],
    start: { label: "Create the Slack App", url: SLACK_APP },
    address: {
      label: "Slack Address",
      placeholder: "https://hooks.slack.com/services/…",
      host: /^hooks\.slack(-gov)?\.com$/,
      path: /^\/services\//,
    },
    sign_in: { type: "none" },
    operations: [
      {
        key: "post",
        name: "Post a Message",
        method: "POST",
        path: "",
        fields: [message("text", { writes: "slack" })],
      },
    ],
    guide: "https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/",
    refusals: [
      {
        status: 403,
        says: /action_prohibited/,
        code: "not_allowed",
        advice: "An administrator of your Slack workspace restricts who may post. Ask them to allow the app.",
      },
      { status: 403, code: "gone", advice: NEW_SLACK_ADDRESS },
      { status: 404, code: "gone", advice: NEW_SLACK_ADDRESS },
      {
        status: 410,
        code: "gone",
        advice: "The channel is archived. Open it again in Slack, or connect another channel.",
      },
    ],
    test: "Posts your message in the channel, where everyone in it can read it.",
  },
  {
    key: "teams",
    name: "Microsoft Teams",
    category: "messages",
    icon: "users",
    tone: "blue",
    description: "Post in a channel when something happens here.",
    by: "address",
    steps: [
      "Use the Teams of a work or school account. A personal one can't get messages from other apps.",
      'Open the menu "…" of the channel and choose "Workflows".',
      'Choose "Send webhook alerts to a channel" and save it.',
      "Copy the address that Teams shows, and paste it here. Each channel has its own address.",
    ],
    address: {
      label: "Teams Address",
      placeholder: "https://….environment.api.powerplatform.com/…",
      host: /\.(logic\.azure\.com|environment\.api\.powerplatform\.com)$/,
    },
    sign_in: { type: "none" },
    operations: [
      {
        key: "post",
        name: "Post a Message",
        method: "POST",
        path: "",
        fields: [
          { key: "type", in: "body", name: "type", value: "message" },
          {
            key: "kind",
            in: "body",
            name: "attachments.0.contentType",
            value: "application/vnd.microsoft.card.adaptive",
          },
          {
            key: "schema",
            in: "body",
            name: "attachments.0.content.$schema",
            value: "http://adaptivecards.io/schemas/adaptive-card.json",
          },
          { key: "card", in: "body", name: "attachments.0.content.type", value: "AdaptiveCard" },
          { key: "version", in: "body", name: "attachments.0.content.version", value: "1.4" },
          { key: "block", in: "body", name: "attachments.0.content.body.0.type", value: "TextBlock" },
          { key: "wrap", in: "body", name: "attachments.0.content.body.0.wrap", value: true },
          message("attachments.0.content.body.0.text", { writes: "teams" }),
        ],
      },
    ],
    guide:
      "https://support.microsoft.com/en-us/teams/apps-service/create-incoming-webhooks-with-workflows-for-microsoft-teams",
    refusals: [
      {
        status: 401,
        code: "refused_key",
        advice: 'Open the workflow in Teams and let "Anyone" trigger it. The template for a whole channel does that.',
      },
    ],
    test: "Posts your message in the channel. Teams first takes it and posts it a moment later, so look in the channel.",
  },
  {
    key: "twilio",
    name: "Twilio SMS",
    category: "messages",
    icon: "message",
    tone: "red",
    description: "Send text messages to phones.",
    by: "address",
    steps: [
      "In the Twilio Console, copy your Account SID and put it at the end of the address below.",
      'Open "Settings", "Account settings" and "API keys & auth tokens", create a standard API key, and enter its SID and secret here.',
    ],
    address: {
      label: "Address with Your Account SID",
      placeholder: "https://api.twilio.com/2010-04-01/Accounts/AC…",
      host: /^api\.twilio\.com$/,
      path: /^\/2010-04-01\/Accounts\/AC\w+\/?$/,
    },
    sign_in: { type: "basic", username_label: "API Key SID", secret_label: "API Key Secret" },
    operations: [
      {
        key: "sms",
        name: "Send a Text Message",
        method: "POST",
        path: "/Messages.json",
        format: "form",
        reaches_person: true,
        fields: [
          {
            key: "to",
            in: "body",
            name: "To",
            label: "To",
            type: "text",
            required: true,
            hint: "With the country code, such as +919812345678",
          },
          {
            key: "from",
            in: "body",
            name: "From",
            label: "From",
            type: "text",
            required: true,
            hint: "One of your Twilio numbers",
          },
          message("Body", { writes: "sms" }),
        ],
        answer: ["sid", "status"],
      },
    ],
    guide: "https://www.twilio.com/docs/iam/api-keys/keys-in-console",
    refusals: [
      {
        status: 400,
        says: /"code":\s*21211\b/,
        code: "rejected",
        advice: "Twilio doesn't know the phone number. Write it with the country code, such as +919812345678.",
      },
      {
        status: 400,
        says: /"code":\s*21608\b/,
        code: "rejected",
        advice: "A trial account of Twilio only writes to numbers that you verified there.",
      },
    ],
    test: "Sends a text message. Twilio counts it on your bill.",
  },
  {
    key: "hubspot",
    name: "HubSpot",
    category: "crm",
    icon: "contact",
    tone: "orange",
    description: "Add candidates or clients to your HubSpot contacts.",
    by: "address",
    steps: [
      'In HubSpot, open "Development", then "Keys" and "Service keys". You need to be a super admin there.',
      'Press "Create service key", give it a name, and add the scope "crm.objects.contacts.write".',
      "Create it, copy the key, and paste it here.",
    ],
    address: {
      label: "Address",
      placeholder: "https://api.hubapi.com",
      host: /^api\.hubapi\.com$/,
      fixed: "https://api.hubapi.com",
    },
    sign_in: { type: "bearer", secret_label: "Service Key" },
    operations: [
      {
        key: "add_or_update",
        name: "Add or Update a Contact",
        method: "POST",
        path: HUBSPOT_CONTACTS,
        fields: HUBSPOT_FIELDS,
        if_there: { method: "PATCH", path: `${HUBSPOT_CONTACTS}/{email}`, query: { idProperty: "email" } },
        answer: ["id"],
      },
      {
        key: "contact",
        name: "Create a Contact",
        method: "POST",
        path: HUBSPOT_CONTACTS,
        fields: HUBSPOT_FIELDS,
        answer: ["id"],
      },
    ],
    guide: "https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/account-service-keys",
    refusals: [
      {
        status: 409,
        code: "already_there",
        advice: "HubSpot already has a contact with this email address. Nothing was added or changed there.",
      },
      {
        status: 401,
        code: "refused_key",
        advice: "HubSpot doesn't know this key. Copy the service key again and put it in the connection.",
      },
      {
        status: 403,
        code: "not_allowed",
        advice: 'Add the scope "crm.objects.contacts.write" to the service key in HubSpot, then retry.',
      },
    ],
    test: "Adds or updates a contact in HubSpot with the values you enter here.",
  },
  {
    key: CALENDAR_LINK,
    name: "Calendar Link",
    category: "calendar",
    icon: "calendar",
    tone: "green",
    description: "Shows your interviews in Google Calendar, Outlook or Apple Calendar through a private link.",
    by: "link",
    steps: [
      'Google Calendar, on a computer: next to "Other calendars" press +, choose "From URL" and paste the address.',
      'Outlook on the web: open the calendar, choose "Add calendar", then "Subscribe from web", and paste the address.',
      'Apple Calendar on a Mac: choose "New Calendar Subscription" in the File menu. On an iPhone: Calendars, "Add Calendar", then "Add Subscription Calendar".',
    ],
  },
  {
    key: GOOGLE_CALENDAR,
    name: "Google Calendar",
    category: "calendar",
    icon: "calendar",
    tone: "blue",
    description: "Adds your interviews to your calendar with a Google Meet link, and shows when you are busy.",
    by: "account",
    steps: [],
    test: "Asks your calendar when you are busy today. Nothing is changed in it.",
  },
  {
    key: "zapier",
    name: "Zapier",
    category: "automation",
    icon: "zap",
    tone: "orange",
    description: "Send what happens here to the apps that Zapier knows, such as Google Sheets or Slack.",
    by: "address",
    steps: [
      'In Zapier, create a Zap and choose "Webhooks by Zapier" as its trigger. Zapier asks for a paid plan for it.',
      'Choose the event "Catch Hook" and press Continue.',
      "Copy the address that Zapier shows, and paste it here.",
    ],
    address: {
      label: "Zapier Address",
      placeholder: "https://hooks.zapier.com/hooks/catch/…",
      host: /^hooks\.zapier\.com$/,
    },
    guide: "https://help.zapier.com/hc/en-us/articles/8496288690317",
    refusals: [
      {
        status: 404,
        code: "not_found",
        advice: "The Zap was turned off or deleted. Turn it on in Zapier, then retry.",
      },
    ],
    test: `${SENDS_ONE} In Zapier, press "Test trigger" to see it. A Zap that is on will run.`,
  },
  {
    key: "make",
    name: "Make",
    category: "automation",
    icon: "workflow",
    tone: "purple",
    description: "Start a Make scenario when something happens here, and work with its answer.",
    by: "address",
    steps: [
      'In Make, start a scenario with the module "Webhooks" and choose "Custom webhook".',
      'Choose "Create a webhook", save it, and copy its address.',
      'Paste the address here. In Make press "Run once", and then send a message from here, so that Make learns the details.',
      "At the end switch the scenario on in Make, so that it runs by itself.",
    ],
    address: {
      label: "Make Address",
      placeholder: "https://hook.eu1.make.com/…",
      host: /^hook\.([a-z0-9-]+\.)?(make|integromat)\.com$/,
    },
    guide: "https://apps.make.com/gateway",
    test: `${SENDS_ONE} In Make, press "Run once" first to see it. A scenario that is on will run.`,
  },
  {
    key: "n8n",
    name: "n8n",
    category: "automation",
    icon: "network",
    tone: "red",
    description: "Start an n8n workflow, in their cloud or on your own server.",
    by: "address",
    steps: [
      'In n8n, start a workflow with the node "Webhook" and set its method to POST.',
      'Choose "Production URL" at the top of the node, copy the address, and paste it here.',
      "Publish the workflow, because n8n answers at that address only then.",
    ],
    guide: "https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook",
    refusals: [
      {
        status: 404,
        code: "not_found",
        advice: "Publish the workflow in n8n, and use its production address, not the one for tests.",
      },
    ],
    checks_signature: true,
    address: { label: "n8n address", placeholder: "https://example.app.n8n.cloud/webhook/…" },
    test: `${SENDS_ONE} The workflow will run.`,
  },
  {
    key: "webhook",
    name: "Webhook to Any Address",
    category: "data",
    icon: "webhook",
    tone: "blue",
    description: "Send signed messages to any web address, such as your payroll or your own server.",
    by: "address",
    steps: [
      "Ask whoever runs the other system for the address that takes messages in JSON.",
      "Paste the address here. Add the key too, if they gave you one.",
      "Give them the signing secret, so that they can check that a message comes from you.",
    ],
    checks_signature: true,
    address: { label: "Web Address", placeholder: "https://example.com/webhook" },
    test: SENDS_ONE,
  },
  {
    key: "incoming",
    name: "Data from Another System",
    category: "data",
    icon: "inbox",
    tone: "green",
    description: "Let another system send its jobs or candidates here, and link its fields to ours.",
    by: "mapping",
    steps: [
      "In the Mapping Builder, upload an example of the data and link its fields to ours.",
      "Turn on the address of that mapping.",
      "Give the address to the other system. What it sends arrives here by itself.",
    ],
  },
  {
    key: "gemini",
    name: "Google Gemini",
    category: "service",
    icon: "sparkles",
    tone: "blue",
    description: "The AI behind the agents, the matching and the reading of resumes.",
    by: "server",
    steps: ["Whoever runs the app sets its key on the server."],
    test: "Asks the AI one very short question.",
  },
  {
    key: "email",
    name: "Email",
    category: "service",
    icon: "mail",
    tone: "red",
    description: "Sends the emails of the app and of your events.",
    by: "server",
    steps: ["Whoever runs the app sets up its email account on the server."],
    test: "Sends one short email to you.",
  },
];

export const findIntegration = (key: unknown) => INTEGRATIONS.find((one) => one.key === key);

/** Whether an address can be one of this integration. */
export const isAddressOf = ({ address }: Integration, url: string) => {
  const { hostname, pathname } = new URL(url);
  return !!address && (address.host?.test(hostname) ?? true) && (address.path?.test(pathname) ?? true);
};

/** The one that an address clearly belongs to. */
export const integrationOf = (url: string) =>
  INTEGRATIONS.find((one) => one.address?.host && isAddressOf(one, url))?.key ?? "webhook";

/** Whether it takes our messages about events as they are, rather than calls that it describes itself. */
export const takesEvents = (key: string) => key !== OWN && !findIntegration(key)?.operations;
