import { Crown } from "lucide-react";
import { AccountFromLink } from "@/components/auth/AccountFromLink";
import { authService } from "@/services/authService";

/** Where the link leads that the server gives while there is no administrator. */
const SetUp = () => (
  <AccountFromLink
    icon={Crown}
    title="Become the Administrator"
    description="You will manage users, roles and departments"
    confirmText="Continue"
    welcome="You are the administrator now"
    read={async (key) => {
      await authService.checkSetup(key);
      return {};
    }}
    open={(account) => authService.setUp(account)}
    passwordHint="Already have an account? Enter its email address and password."
  />
);

export default SetUp;
