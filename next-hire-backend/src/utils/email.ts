import nodemailer, { type Transporter } from "nodemailer";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import type { Invitation } from "./calendarInvitation";
import { logger } from "./logger";

// EMAIL_PROVIDER=ses uses Amazon SES (via the App Runner instance role's IAM
// permissions - no SMTP credentials needed). Anything else falls back to a
// generic SMTP transport (nodemailer), used for local development.
const EMAIL_PROVIDER = process.env.EMAIL_PROVIDER || "smtp";

// While trying things out, every email goes to this one inbox instead of to the people. Never in production.
const TEST_INBOX = process.env.NODE_ENV === "production" ? "" : (process.env.EMAIL_TEST_INBOX ?? "").trim();

/**
 * Why an email didn't go out. "unverified" is Amazon's rule for new accounts:
 * until it is lifted, they only send to addresses that were confirmed there.
 */
export type EmailProblem = "failed" | "unverified";

// Validate SMTP configuration
const validateEmailConfig = () => {
  const required = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "FROM_EMAIL"];
  const missing = required.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    logger.warn(`Missing email configuration: ${missing.join(", ")}`);
    return false;
  }
  return true;
};

// Create SMTP transporter with validation
let transporter: Transporter | null = null;

if (EMAIL_PROVIDER === "ses") {
  if (!process.env.FROM_EMAIL) {
    logger.warn("EMAIL_PROVIDER=ses but FROM_EMAIL is not set");
  } else {
    const sesClient = new SESv2Client({ region: process.env.SES_REGION || "us-east-1" });
    transporter = nodemailer.createTransport({ SES: { sesClient, SendEmailCommand } });
    logger.info(`Email transporter configured successfully (provider: ses, from: ${process.env.FROM_EMAIL})`);
  }
} else if (validateEmailConfig()) {
  try {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587"),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    // Verify connection
    transporter.verify((error) => {
      if (error) {
        logger.error("Email transporter verification failed:", error);
      } else {
        logger.info("Email transporter configured successfully (provider: smtp)");
      }
    });
  } catch (error) {
    logger.error("Failed to create email transporter:", error);
  }
} else {
  logger.warn("Email transporter not initialized - missing configuration");
}

export interface EmailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  /** Where an answer goes. Left out: to the app's own address. */
  replyTo?: string;
  attachments?: EmailAttachment[];
  /** Mail programs show it with a button for the calendar. */
  invitation?: Invitation;
  /** A page where the receiver can stop these emails. Mail programs show it as a button. */
  stopUrl?: string;
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  /** For a picture inside the email, which shows it as `<img src="cid:…">`. */
  cid?: string;
}

/** Whether emails can go out at all. */
export const canSendEmail = () => !!process.env.FROM_EMAIL && !!transporter;

/** Who all emails come from. */
export const senderOf = () => ({
  name: process.env.FROM_NAME || "The Next Hire",
  email: process.env.FROM_EMAIL || "no-reply@localhost",
});

/** Where an email to someone really goes. */
export const inboxOf = (address: string) => TEST_INBOX || address;

/** The logins of the demo data, at a domain that belongs to somebody else. */
const DEMO_LOGIN = /_demo@next-hire\.com$/i;
/** Names that are kept free for examples (RFC 2606). */
const EXAMPLE = /[@.]example\.(com|net|org)$|\.(example|invalid|test|localhost)$/i;

export const isDemoLogin = (address: string) => DEMO_LOGIN.test(address);

/** Whether somebody can read what is sent there. Sending elsewhere would only bounce, and count against us. */
export const hasMailbox = (address: string) => !DEMO_LOGIN.test(address) && !EXAMPLE.test(address);

/** On a developer's computer and in tests these are the usual accounts. */
export const isDemoAddress = (address: string) => process.env.NODE_ENV === "production" && !hasMailbox(address);

const ADDRESS = /[^\s<>@,;:]+@[^\s<>@,;:]+/g;

/** An address as a log may hold it: enough to find the email, not who it is. */
const masked = (address: string) => address.replace(/^(.).*@/, "$1…@");

/** Sends an email. Gives back what went wrong, or nothing when it went out. */
export const deliverEmail = async (given: EmailOptions): Promise<EmailProblem | undefined> => {
  const options = TEST_INBOX
    ? { ...given, to: inboxOf(given.to), subject: `[To ${given.to}] ${given.subject}` }
    : given;
  if (isDemoAddress(options.to)) {
    logger.warn("Email not sent: this address has no mailbox");
    return "unverified";
  }
  if (!process.env.FROM_EMAIL) {
    logger.error("FROM_EMAIL not configured in environment variables");
    return "failed";
  }

  if (!transporter) {
    logger.error("Email transporter not configured. Please check your .env file.");
    return "failed";
  }

  try {
    const { name, email } = senderOf();
    const mailOptions = {
      from: `${name} <${email}>`,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      replyTo: options.replyTo,
      attachments: options.attachments,
      ...(options.invitation && { icalEvent: { ...options.invitation, filename: "invitation.ics" } }),
      ...(options.stopUrl && { list: { unsubscribe: options.stopUrl } }),
    };

    const info = await transporter.sendMail(mailOptions);
    logger.info(`Email sent to ${masked(options.to)}`, {
      messageId: info.messageId,
    });
    return undefined;
  } catch (error) {
    // Mail servers add their own answer to the error.
    const { message, response, responseCode } = error as Error & { response?: string; responseCode?: number };
    logger.error("Failed to send email:", {
      error: message.replace(ADDRESS, masked),
      to: masked(options.to),
      ...(response && { response: response.replace(ADDRESS, masked) }),
      ...(responseCode && { responseCode }),
    });

    // If it's a Resend limitation error, provide helpful message
    if (response?.includes("only send testing emails")) {
      logger.error(
        "Resend limitation: You can only send to verified email or need domain verification. See: https://resend.com/domains",
      );
    }

    return /not verified/i.test(message) ? "unverified" : "failed";
  }
};

/** Sends an email, and says whether it went out. */
export const sendEmail = async (options: EmailOptions): Promise<boolean> => !(await deliverEmail(options));
