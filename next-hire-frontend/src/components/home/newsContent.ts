import { formatDate } from "@/lib/format";

export interface NewsItem {
  id: number | string;
  title: string;
  category: string;
  timestamp: string;
  summary: string;
  source?: string;
  link?: string;
}

const QUOTES = [
  {
    text: "Hire slow, fire fast. Take your time in the hiring process — it saves enormous pain later.",
    author: "Recruiting Wisdom",
  },
  {
    text: "The secret to successful hiring is this: look for people who want to change the world.",
    author: "Marc Benioff",
  },
  { text: "You need to have a collaborative hiring process.", author: "Steve Jobs" },
  {
    text: "Clients do not come first. Employees come first. If you take care of your employees, they will take care of the clients.",
    author: "Richard Branson",
  },
  { text: "Great vision without great people is irrelevant.", author: "Jim Collins" },
  {
    text: "A-players hire A-players; B-players hire C-players. One bad hire brings the whole team down.",
    author: "Silicon Valley Maxim",
  },
  {
    text: "The best executive is the one who has sense enough to pick good people to do what needs to be done.",
    author: "Theodore Roosevelt",
  },
  {
    text: "It's not the tools you have faith in — tools are just tools. They work or they don't work. It's the people you have faith in or not.",
    author: "Steve Jobs",
  },
  {
    text: "Acquiring the right talent is the most important key to growth. Hiring was — and still is — the most important thing we do.",
    author: "Marc Andreessen",
  },
  { text: "If you think hiring professionals is expensive, try hiring amateurs.", author: "Red Adair" },
  {
    text: "Always treat your employees exactly as you want them to treat your best customers.",
    author: "Stephen R. Covey",
  },
  {
    text: "Train people well enough so they can leave; treat them well enough so they don't want to.",
    author: "Richard Branson",
  },
  {
    text: "The competition to hire the best will increase in the years ahead. Companies that give extra flexibility to employees will have the edge.",
    author: "Bill Gates",
  },
  {
    text: "The key to keeping your team inspired is giving them autonomy, mastery, and purpose.",
    author: "Daniel H. Pink",
  },
  { text: "Culture eats strategy for breakfast.", author: "Peter Drucker" },
];

/** A few quotes in a different order each time. */
export const pickQuotes = (): NewsItem[] =>
  [...QUOTES]
    .sort(() => Math.random() - 0.5)
    .slice(0, 4)
    .map(({ text, author }) => ({
      id: text,
      title: text.length > 90 ? `${text.slice(0, 90)}…` : text,
      category: "Quote of the Day",
      timestamp: "Today",
      summary: `"${text}"`,
      source: `— ${author}`,
    }));

// The Guardian's open API. A free key from https://open-platform.theguardian.com/access/
// goes in VITE_GUARDIAN_API_KEY; the shared "test" key has a low limit.
const GUARDIAN_API_KEY = import.meta.env.VITE_GUARDIAN_API_KEY || "test";
const NEWS_TOPICS = "hiring OR workforce OR employment OR staffing OR recruitment";

interface GuardianArticle {
  id: string;
  webTitle: string;
  webUrl: string;
  webPublicationDate: string;
  sectionName?: string;
  fields?: { trailText?: string };
}

const stripHtml = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() ?? "";

export const loadMarketInsights = async (): Promise<NewsItem[]> => {
  const query = new URLSearchParams({
    q: NEWS_TOPICS,
    section: "business",
    "show-fields": "trailText",
    "page-size": "5",
    "order-by": "newest",
    "api-key": GUARDIAN_API_KEY,
  });
  const response = await fetch(`https://content.guardianapis.com/search?${query}`);
  if (!response.ok) throw new Error("The news could not be loaded");
  const articles: GuardianArticle[] = (await response.json()).response?.results ?? [];
  return articles.map((article) => ({
    id: article.id,
    title: stripHtml(article.webTitle),
    category: article.sectionName || "Business",
    timestamp: formatDate(article.webPublicationDate),
    summary: stripHtml(article.fields?.trailText ?? ""),
    source: "The Guardian",
    link: article.webUrl,
  }));
};
