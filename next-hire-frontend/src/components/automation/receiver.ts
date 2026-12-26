/** "Asha Rao (asha@example.com)", so that whoever approves an email sees where it goes. */
export const receiverOf = ({ to, to_email }: { to?: string; to_email?: string }) =>
  to && to_email && to !== to_email ? `${to} (${to_email})` : to || to_email;
