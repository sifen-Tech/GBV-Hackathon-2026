import nodemailer from "nodemailer";

const emailHost = process.env.EMAIL_HOST;
const emailPort = Number(process.env.EMAIL_PORT || 587);
const emailUser = process.env.EMAIL_USER;
const emailPassword = process.env.EMAIL_PASSWORD;
const emailFrom = process.env.EMAIL_FROM || emailUser;
const senderName = process.env.EMAIL_SENDER_NAME || "SafeLink";

if (!emailHost || !emailUser || !emailPassword) {
  console.warn(
    "Email configuration is incomplete. Check EMAIL_HOST, EMAIL_USER, and EMAIL_PASSWORD.",
  );
}

const transporter = nodemailer.createTransport({
  host: emailHost,
  port: emailPort,
  secure: emailPort === 465,
  auth: {
    user: emailUser,
    pass: emailPassword,
  },
});

function ensureEmailConfigured(): void {
  if (!emailHost || !emailUser || !emailPassword || !emailFrom) {
    throw new Error(
      "Email configuration is incomplete. Check EMAIL_HOST, EMAIL_USER, and EMAIL_PASSWORD.",
    );
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const sendProfessionalCredentials = async (
  email: string,
  name: string,
  accountId: string,
  roleLabel: string,
  temporaryPassword: string,
): Promise<void> => {
  ensureEmailConfigured();

  const safeName = escapeHtml(name);
  const safeId = escapeHtml(accountId);
  const safeRole = escapeHtml(roleLabel);
  const safeTemp = escapeHtml(temporaryPassword);

  await transporter.sendMail({
    from: `"${senderName}" <${emailFrom}>`,
    to: email,
    subject: `SafeLink ${roleLabel} Account`,
    text: `Hello ${name},

Your SafeLink ${roleLabel.toLowerCase()} account has been created.

Your login credentials are:

Account ID:
${accountId}

Temporary Password:
${temporaryPassword}

Please use these credentials to log in to SafeLink.

You will be required to change your temporary password after your first login.

If you did not expect this account, please contact the SafeLink administrator.

SafeLink Team`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2>SafeLink ${safeRole} Account</h2>
        <p>Hello ${safeName},</p>
        <p>Your SafeLink ${safeRole.toLowerCase()} account has been created successfully.</p>
        <p>Your login credentials are:</p>
        <div style="background: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <p><strong>Account ID:</strong> ${safeId}</p>
          <p><strong>Temporary Password:</strong> ${safeTemp}</p>
        </div>
        <p>Please use these credentials to log in to SafeLink.</p>
        <p>You will be required to change your temporary password after your first login.</p>
        <p>If you did not expect this account, please contact the SafeLink administrator.</p>
        <p>SafeLink Team</p>
      </div>
    `,
  });
};

export const sendAdvisorCredentials = async (
  email: string,
  advisorName: string,
  advisorId: string,
  temporaryPassword: string,
): Promise<void> => {
  await sendProfessionalCredentials(
    email,
    advisorName,
    advisorId,
    "Advisor",
    temporaryPassword,
  );
};

export const sendPasswordResetOtp = async (
  email: string,
  recipientName: string,
  otp: string,
  accountLabel = "account",
): Promise<void> => {
  ensureEmailConfigured();

  const safeName = escapeHtml(recipientName);
  const safeLabel = escapeHtml(accountLabel);
  const safeOtp = escapeHtml(otp);

  await transporter.sendMail({
    from: `"${senderName}" <${emailFrom}>`,
    to: email,
    subject: "SafeLink Password Reset Code",
    text: `Hello ${recipientName},

We received a request to reset your SafeLink ${accountLabel} password.

Your verification code is:

${otp}

This code will expire in 10 minutes.

If you did not request a password reset, you can safely ignore this email.

SafeLink Team`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2>SafeLink Password Reset</h2>
        <p>Hello ${safeName},</p>
        <p>We received a request to reset your SafeLink ${safeLabel} password.</p>
        <p>Your verification code is:</p>
        <div style="background: #f5f5f5; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0;">
          <h1 style="letter-spacing: 8px;">${safeOtp}</h1>
        </div>
        <p>This code will expire in <strong>10 minutes</strong>.</p>
        <p>If you did not request a password reset, you can safely ignore this email.</p>
        <p>SafeLink Team</p>
      </div>
    `,
  });
};

export const sendAdvisorResetOtp = async (
  email: string,
  advisorName: string,
  otp: string,
): Promise<void> => {
  await sendPasswordResetOtp(email, advisorName, otp, "advisor account");
};

export const sendConfidentialVerificationOtp = async (
  email: string,
  otp: string,
): Promise<void> => {
  ensureEmailConfigured();
  const safeOtp = escapeHtml(otp);

  await transporter.sendMail({
    from: `"${senderName}" <${emailFrom}>`,
    to: email,
    subject: "SafeLink Verification Code",
    text: `Hello,

Use this code to verify your email address for SafeLink account recovery:

${otp}

This code expires in 10 minutes. If you did not request this, you can safely ignore this message.

SafeLink Team`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2>SafeLink Verification Code</h2>
        <p>Use this code to verify your email address for SafeLink account recovery:</p>
        <div style="background: #f5f5f5; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0;">
          <h1 style="letter-spacing: 8px;">${safeOtp}</h1>
        </div>
        <p>This code expires in <strong>10 minutes</strong>.</p>
        <p>If you did not request this, you can safely ignore this message.</p>
        <p>SafeLink Team</p>
      </div>
    `,
  });
};

export const sendConfidentialResetOtp = async (
  email: string,
  otp: string,
): Promise<void> => {
  await sendPasswordResetOtp(email, "SafeLink User", otp, "SafeLink");
};

/**
 * Sends a strictly generic account update email.
 * Never includes report reference numbers, status values, or any report content.
 */
export const sendGenericAccountUpdateEmail = async (
  email: string,
): Promise<void> => {
  ensureEmailConfigured();

  await transporter.sendMail({
    from: `"${senderName}" <${emailFrom}>`,
    to: email,
    subject: "SafeLink Account Update",
    text: `Hello,

You have an update in your SafeLink account.

Please log in to SafeLink when it is safe and private to do so.

SafeLink Team`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2>SafeLink Account Update</h2>
        <p>You have an update in your SafeLink account.</p>
        <p>Please log in to SafeLink when it is safe and private to do so.</p>
        <p>SafeLink Team</p>
      </div>
    `,
  });
};

export const sendOrganizationVerificationOtp = async (
  email: string,
  orgName: string,
  otp: string,
): Promise<void> => {
  ensureEmailConfigured();

  const safeOrg = escapeHtml(orgName);
  const safeOtp = escapeHtml(otp);

  await transporter.sendMail({
    from: `"${senderName}" <${emailFrom}>`,
    to: email,
    subject: "SafeLink Organization Email Verification Code",
    text: `Hello ${orgName},

Use this one-time code to verify your organization contact email on SafeLink:

${otp}

This code expires in 10 minutes.

SafeLink Team`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2>SafeLink Organization Verification</h2>
        <p>Hello ${safeOrg},</p>
        <p>Use this one-time code to verify your organization contact email on SafeLink:</p>
        <div style="background: #f5f5f5; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0;">
          <h1 style="letter-spacing: 8px;">${safeOtp}</h1>
        </div>
        <p>This code expires in <strong>10 minutes</strong>.</p>
        <p>SafeLink Team</p>
      </div>
    `,
  });
};

export function buildNeutralOrganizationInvitationEmail(params: {
  inviteUrl: string;
  inviteCode: string;
  expiresAt: Date;
}): { subject: string; text: string; html: string } {
  const expiryLabel = params.expiresAt.toISOString().slice(0, 10);
  const safeUrl = escapeHtml(params.inviteUrl);
  const safeCode = escapeHtml(params.inviteCode);
  const safeExpiry = escapeHtml(expiryLabel);

  // Strictly neutral wording: never mentions violence, abuse, GBV, or reporting.
  const subject = "Your workplace wellbeing access is ready";
  const text = `Hello,

Your workplace wellbeing access is ready through SafeLink.

You can activate your personal wellbeing resources using the link below or by entering your invitation code:

Activation Link:
${params.inviteUrl}

Invitation Code:
${params.inviteCode}

This invitation expires on ${expiryLabel}.

If you prefer not to use this invitation, you may ignore this message.

Workplace Wellbeing Team`;

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;">
      <h2>Your workplace wellbeing access is ready</h2>
      <p>Your workplace wellbeing access is ready through SafeLink.</p>
      <p>You can activate your personal wellbeing resources using the link below or by entering your invitation code:</p>
      <div style="background: #f5f5f5; padding: 16px; border-radius: 8px; margin: 20px 0;">
        <p><strong>Invitation Code:</strong> ${safeCode}</p>
        <p><a href="${safeUrl}" style="color: #176B3A; font-weight: bold;">Activate Wellbeing Access</a></p>
      </div>
      <p>This invitation expires on <strong>${safeExpiry}</strong>.</p>
      <p>If you prefer not to use this invitation, you may ignore this message.</p>
      <p>Workplace Wellbeing Team</p>
    </div>
  `;

  return { subject, text, html };
}

export const sendOrganizationInvitationEmail = async (params: {
  email: string;
  inviteUrl: string;
  inviteCode: string;
  expiresAt: Date;
}): Promise<void> => {
  ensureEmailConfigured();
  const payload = buildNeutralOrganizationInvitationEmail(params);

  await transporter.sendMail({
    from: `"${senderName}" <${emailFrom}>`,
    to: params.email,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
  });
};
