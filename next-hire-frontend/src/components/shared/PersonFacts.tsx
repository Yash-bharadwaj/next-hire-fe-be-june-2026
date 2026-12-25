import { Download, Globe, Linkedin, Mail, Phone } from "lucide-react";
import { DocumentLink } from "@/components/DocumentLink";
import { ExpandableBadgeList } from "@/components/ExpandableBadgeList";
import { ExpandableText } from "@/components/ExpandableText";
import { Fact, IconLine } from "@/components/shared/Facts";

const LINK = "flex items-center gap-1 text-blue-700 hover:underline";

/** Email address and phone number, ready to use. */
export const ContactLines = ({ email, phone }: { email?: string | null; phone?: string | null }) => (
  <>
    <IconLine icon={Mail}>
      {email && (
        <a href={`mailto:${email}`} className="hover:underline">
          {email}
        </a>
      )}
    </IconLine>
    <IconLine icon={Phone}>
      {phone && (
        <>
          <a href={`tel:${phone}`} className="hover:underline">
            {phone}
          </a>
          <a
            href={`https://wa.me/${phone.replace(/\D/g, "")}`}
            target="_blank"
            rel="noreferrer"
            className="ml-2 text-xs text-green-600 hover:underline"
          >
            WhatsApp
          </a>
        </>
      )}
    </IconLine>
  </>
);

interface ProfileLinksProps {
  linkedin?: string | null;
  portfolio?: string | null;
  resumeKey?: string | null;
}

export const ProfileLinks = ({ linkedin, portfolio, resumeKey }: ProfileLinksProps) =>
  linkedin || portfolio || resumeKey ? (
    <div className="flex flex-wrap items-center gap-4 text-sm">
      {linkedin && (
        <a href={linkedin} target="_blank" rel="noreferrer" className={LINK}>
          <Linkedin className="size-4" />
          LinkedIn
        </a>
      )}
      {portfolio && (
        <a href={portfolio} target="_blank" rel="noreferrer" className={LINK}>
          <Globe className="size-4" />
          Portfolio
        </a>
      )}
      {resumeKey && (
        <DocumentLink documentKey={resumeKey} className={LINK}>
          <Download className="size-4" />
          Resume
        </DocumentLink>
      )}
    </div>
  ) : null;

export const SkillsFact = ({ label, skills }: { label: string; skills?: string[] | null }) =>
  skills?.length ? (
    <Fact label={label}>
      <div className="mt-1.5">
        <ExpandableBadgeList items={skills} initialCount={6} />
      </div>
    </Fact>
  ) : null;

/** A longer text that opens on request. */
export const TextFact = ({ label, text }: { label: string; text?: string | null }) =>
  text ? (
    <Fact label={label}>
      <ExpandableText text={text} maxLength={300} className="text-foreground/80" />
    </Fact>
  ) : null;
