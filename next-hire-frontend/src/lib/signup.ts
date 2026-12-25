const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

/** What is wrong in a sign-up form, per field. */
export const findSignupErrors = (values: Record<string, string>, required: string[]): Record<string, string> => {
  const errors: Record<string, string> = {};
  const { email = "", password = "", confirmPassword = "" } = values;
  if (email.trim() && !EMAIL.test(email.trim())) errors.email = "Invalid email";
  if (password.length < MIN_PASSWORD_LENGTH) errors.password = `Min. ${MIN_PASSWORD_LENGTH} characters`;
  if (password !== confirmPassword) errors.confirmPassword = "Doesn't match";
  for (const name of [...required, "password"]) if (!values[name]?.trim()) errors[name] = "Required";
  return errors;
};

/** "Maria De La Cruz" becomes Maria and De La Cruz. */
export const splitFullName = (fullName: string) => {
  const [first_name, ...others] = fullName.trim().split(/\s+/);
  return { first_name, last_name: others.join(" ") };
};
