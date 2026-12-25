import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, LifeBuoy, MessageCircle, Send, X } from "lucide-react";
import { Link } from "react-router-dom";
import { findTopic, topicsFor, type HelpTopic } from "@/components/maya/helpTopics";
import { IconButton } from "@/components/shared/IconButton";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/contexts/AuthContext";

interface Message {
  id: number;
  from: "person" | "maya";
  text: string;
  link?: HelpTopic["link"];
}

const GREETING: Message = {
  id: 0,
  from: "maya",
  text: "Hi, I'm Maya. I know my way around this app: ask me how to do something, or pick a question below. I can't look up your data.",
};

const MayaAvatar = () => (
  <Avatar className="h-8 w-8">
    <AvatarFallback className="bg-gradient-to-br from-purple-100 to-blue-100 text-purple-600">
      <LifeBuoy className="size-4" />
    </AvatarFallback>
  </Avatar>
);

/** The in-app guide. It answers from a fixed list of questions, and says so. */
export function MayaChatbot() {
  const { user } = useAuth();
  const topics = topicsFor(user?.role);
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([GREETING]);
  const [question, setQuestion] = useState("");
  const endOfChat = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endOfChat.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  const ask = (text: string, topic = findTopic(topics, text)) =>
    setMessages((known) => [
      ...known,
      { id: known.length, from: "person", text },
      topic
        ? { id: known.length + 1, from: "maya", text: topic.answer, link: topic.link }
        : {
            id: known.length + 1,
            from: "maya",
            text: "I don't have an answer to that. Try one of the questions below, or send a ticket and the team will help.",
            link: { to: "/dashboard/tickets", label: "Open Tickets" },
          },
    ]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!question.trim()) return;
    ask(question.trim());
    setQuestion("");
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          aria-label="Help from Maya"
          title="Help from Maya"
          className="shrink-0 rounded-full bg-gradient-to-r from-purple-600 via-blue-600 to-indigo-600 text-white hover:from-purple-700 hover:via-blue-700 hover:to-indigo-700"
        >
          <MessageCircle />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        aria-label="Help from Maya"
        className="flex h-[min(600px,calc(100vh-5rem))] w-[min(24rem,calc(100vw-1rem))] flex-col overflow-hidden p-0 shadow-2xl"
      >
        <div className="flex items-center gap-3 bg-gradient-to-r from-purple-600 via-blue-600 to-indigo-600 p-4 text-white">
          <LifeBuoy className="size-6 shrink-0" />
          <div className="flex-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              Maya
              <Badge variant="secondary" className="border-white/30 bg-white/20 text-white">
                Guide
              </Badge>
            </h2>
            <p className="text-xs text-blue-100">Help with finding your way</p>
          </div>
          <IconButton
            label="Close"
            icon={X}
            onClick={() => setIsOpen(false)}
            className="text-white hover:bg-white/20 hover:text-white"
          />
        </div>

        <div aria-live="polite" className="flex-1 space-y-4 overflow-y-auto p-4">
          {messages.map(({ id, from, text, link }) =>
            from === "maya" ? (
              <div key={id} className="flex gap-3">
                <MayaAvatar />
                <div className="max-w-[85%] space-y-2 rounded-xl border border-border bg-white p-3 text-sm text-foreground shadow-sm">
                  <p>{text}</p>
                  {link && (
                    <Link
                      to={link.to}
                      onClick={() => setIsOpen(false)}
                      className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                    >
                      {link.label}
                      <ArrowUpRight className="size-4" />
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div key={id} className="flex justify-end">
                <p className="max-w-[85%] rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 p-3 text-sm text-white">
                  {text}
                </p>
              </div>
            ),
          )}
          <div ref={endOfChat} />
        </div>

        <div className="flex flex-wrap gap-1.5 border-t px-4 py-3">
          {topics.map((topic) => (
            <Button
              key={topic.question}
              variant="outline"
              size="sm"
              className="h-auto whitespace-normal py-1 text-left text-xs"
              onClick={() => ask(topic.question, topic)}
            >
              {topic.question}
            </Button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2 border-t bg-muted/50 p-4">
          <Input
            aria-label="Your question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="How do I..."
            className="bg-white"
          />
          <IconButton
            type="submit"
            label="Send"
            icon={Send}
            size="icon"
            disabled={!question.trim()}
            className="shrink-0 bg-gradient-to-r from-purple-600 to-blue-600 text-white hover:from-purple-700 hover:to-blue-700 hover:text-white"
          />
        </form>
      </PopoverContent>
    </Popover>
  );
}
