import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { teamUrls } from "@/lib/team";
import type { Member } from "@/services/teamService";

/** Someone's photo and name, leading to their page. */
export const PersonName = ({ person, detail }: { person: Member; detail?: ReactNode }) => (
  <div className="flex min-w-0 items-center gap-3">
    <UserAvatar name={person.name} src={person.profile_image_url} />
    <div className="min-w-0 max-w-60">
      <Link
        to={teamUrls.person(person.id)}
        className="block truncate font-medium text-blue-600 hover:text-blue-800 hover:underline"
      >
        {person.name}
      </Link>
      {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
    </div>
  </div>
);
