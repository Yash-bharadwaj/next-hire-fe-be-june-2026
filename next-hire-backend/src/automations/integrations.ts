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
   * mapping that gives the other system an address of ours, or on the server by
   * whoever runs the app.
   */
  by: "address" | "mapping" | "server";
  /** What to do in the other system, in order. */
  steps: string[];
  address?: {
    label: string;
    placeholder: string;
    /** The only hosts that can be right. Left out when it can be anywhere. */
    host?: RegExp;
  };
  /** Whether the other system can check our signature, so that the person needs the signing secret. */
  checks_signature?: boolean;
  /** What happens when someone presses Test, said before they do. */
  test?: string;
}

export const INTEGRATION_CATEGORIES = [
  { key: "automation", label: "Automation tools" },
  { key: "data", label: "Data and your own systems" },
  { key: "service", label: "Built into the app" },
] as const;

const SENDS_TEST = "Sends one real message that is marked as a test.";

export const INTEGRATIONS: Integration[] = [
  {
    key: "zapier",
    name: "Zapier",
    category: "automation",
    icon: "zap",
    tone: "orange",
    description: "Send what happens here to the apps that Zapier knows, such as Google Sheets or Slack.",
    by: "address",
    steps: [
      'In Zapier, make a Zap and choose "Webhooks by Zapier" as its trigger. Zapier asks for a paid plan for it.',
      'Choose the event "Catch Hook" and press Continue.',
      "Copy the address that Zapier shows, and paste it here.",
    ],
    address: {
      label: "Zapier address",
      placeholder: "https://hooks.zapier.com/hooks/catch/…",
      host: /^hooks\.zapier\.com$/,
    },
    test: `${SENDS_TEST} In Zapier, press "Test trigger" to see it. A Zap that is on will run.`,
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
      "Add a webhook, and copy its address.",
      "Paste the address here. Make learns the details from the test message.",
    ],
    address: {
      label: "Make address",
      placeholder: "https://hook.eu1.make.com/…",
      host: /^hook\.([a-z0-9-]+\.)?(make|integromat)\.com$/,
    },
    test: `${SENDS_TEST} A scenario that is on will run.`,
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
      "Copy the production address, and paste it here.",
      "Turn the workflow on, because n8n answers at that address only then.",
    ],
    checks_signature: true,
    address: { label: "n8n address", placeholder: "https://example.app.n8n.cloud/webhook/…" },
    test: `${SENDS_TEST} The workflow will run.`,
  },
  {
    key: "webhook",
    name: "Your own system",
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
    address: { label: "Web address", placeholder: "https://example.com/webhook" },
    test: SENDS_TEST,
  },
  {
    key: "incoming",
    name: "Data from another system",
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
    description: "Sends the emails of the app and of your automations.",
    by: "server",
    steps: ["Whoever runs the app sets up its email account on the server."],
    test: "Sends one short email to you.",
  },
];

export const findIntegration = (key: unknown) => INTEGRATIONS.find((one) => one.key === key);

/** The one that an address belongs to. */
export const integrationOf = (url: string) => {
  const { hostname } = new URL(url);
  return INTEGRATIONS.find(({ address }) => address?.host?.test(hostname))?.key ?? "webhook";
};
