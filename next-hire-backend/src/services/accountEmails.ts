import { layOutEmail } from "../automations/documents/email";
import { toPlainText } from "../automations/documents/text";
import type { FilledBlock } from "../automations/types";
import { appUrl } from "../utils/appUrl";
import { deliverEmail, type EmailProblem } from "../utils/email";

/** Emails to someone who signs up or can't sign in. Gives back what went wrong, or nothing when it went out. */
const send = async (to: string, title: string, blocks: FilledBlock[]): Promise<EmailProblem | undefined> =>
  deliverEmail({ to, subject: title, text: toPlainText(blocks), html: (await layOutEmail({ title, blocks })).html });

const hello = (name?: string): FilledBlock => ({ type: "text", text: name ? `Hi ${name},` : "Hello," });

export const sendOTPEmail = (email: string, otp: string, name?: string) =>
  send(email, "Your verification code", [
    hello(name),
    { type: "text", text: "Enter this code to go on:" },
    { type: "heading", text: otp },
    {
      type: "text",
      text: `It is valid for ${process.env.OTP_EXPIRES_IN || 10} minutes. If you didn't ask for it, you can ignore this email.`,
    },
  ]);

export const sendPasswordResetEmail = (email: string, resetToken: string, name?: string) =>
  send(email, "Reset your password", [
    hello(name),
    { type: "text", text: "You asked for a new password. Choose it here:" },
    { type: "button", label: "Reset Password", url: `${appUrl()}/reset-password?token=${resetToken}` },
    {
      type: "text",
      text: "The link is valid for 1 hour. If you didn't ask for it, you can ignore this email. Your password stays as it is.",
    },
  ]);
