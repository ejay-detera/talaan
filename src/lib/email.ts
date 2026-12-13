import nodemailer from "nodemailer";

export async function submitReminderEmail(
  to: string,
  text: string,
  options?: { subject?: string; html?: string }
): Promise<"submitted" | "failed" | "unknown"> {
  const { MAIL_HOST, MAIL_PORT, MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM_ADDRESS, MAIL_REPLY_TO } = process.env;
  if (!MAIL_HOST || Number(MAIL_PORT) !== 587 || !MAIL_USERNAME || !MAIL_PASSWORD || !MAIL_FROM_ADDRESS) return "failed";

  try {
    const transport = nodemailer.createTransport({
      host: MAIL_HOST, port: 587, secure: false, requireTLS: true,
      auth: { user: MAIL_USERNAME, pass: MAIL_PASSWORD },
      connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
      disableFileAccess: true, disableUrlAccess: true,
    });
    const response = await transport.sendMail({
      from: { name: "Talaan", address: MAIL_FROM_ADDRESS }, replyTo: MAIL_REPLY_TO || MAIL_FROM_ADDRESS,
      to: { name: "", address: to },
      subject: options?.subject || "Talaan balance reminder",
      text,
      ...(options?.html ? { html: options.html } : {}),
    });
    return response.accepted.length === 1 ? "submitted" : "failed";
  } catch (error) {
    if (error instanceof Error && "responseCode" in error && typeof error.responseCode === "number" && error.responseCode >= 400) {
      return "failed";
    }
    return "unknown";
  }
}
