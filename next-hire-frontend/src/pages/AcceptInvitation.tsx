import { UserPlus } from "lucide-react";
import { AccountFromLink } from "@/components/auth/AccountFromLink";
import { authService } from "@/services/authService";

/** Where the link in an invitation leads. */
const AcceptInvitation = () => (
  <AccountFromLink
    icon={UserPlus}
    title="Join Your Team"
    description="Check your name and choose a password to sign in"
    confirmText="Join"
    welcome="Welcome to the team"
    read={(key) => authService.readInvitation(key)}
    open={({ email: _, ...account }) => authService.acceptInvitation(account)}
    hasFixedEmail
  />
);

export default AcceptInvitation;
