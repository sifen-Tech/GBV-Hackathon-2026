import { ConfidentialProfile } from "../models/ConfidentialProfile";
import { Session } from "../models/Session";
import { UserNotification } from "../models/UserNotification";
import { sendGenericAccountUpdateEmail } from "./emailService";
import { getSmsProvider } from "./smsService";

const GENERIC_SMS_TEXT = "You have an update in your SafeLink account.";

/**
 * Records a generic in-app notification for the survivor and optionally
 * sends a generic email or SMS ONLY if:
 * 1. The survivor has a confidential account (anonymous accounts have no contact details).
 * 2. Safe contact preferences permit external contact (`do_not_contact` is false,
 *    and `preferred_method` is "email" or "sms", never "none" or "in_app_only").
 * 3. The target email/phone is verified.
 *
 * Strictly generic wording: never exposes report reference number, status, or content.
 */
export async function notifySurvivorOfReportUpdate(params: {
  safelink_id: string;
  report_id: string;
}): Promise<void> {
  let notificationsMuted = false;
  let accountType: string | undefined;

  try {
    const session = await Session.findOne({ safelink_id: params.safelink_id })
      .select("account_type notifications_muted")
      .lean();
    notificationsMuted = Boolean(session?.notifications_muted);
    accountType = session?.account_type;
  } catch {
    // Fall back to default unmuted in-app recording
  }

  try {
    await UserNotification.create({
      safelink_id: params.safelink_id,
      report_id: params.report_id,
      type: "report_update",
      read: notificationsMuted,
    });
  } catch {
    console.error("[ReportNotification] Failed to persist in-app notification.");
  }

  try {
    if (notificationsMuted || accountType !== "confidential") {
      return;
    }

    const profile = await ConfidentialProfile.findOne({
      safelink_id: params.safelink_id,
    })
      .select(
        "email email_verified phone phone_verified safe_contact_preferences",
      )
      .lean();

    if (!profile) return;

    const prefs = profile.safe_contact_preferences;
    if (!prefs || prefs.do_not_contact) {
      return;
    }

    if (
      prefs.preferred_method === "none" ||
      prefs.preferred_method === "in_app_only"
    ) {
      return;
    }

    if (
      prefs.preferred_method === "email" &&
      profile.email &&
      profile.email_verified
    ) {
      await sendGenericAccountUpdateEmail(profile.email);
      return;
    }

    if (
      prefs.preferred_method === "sms" &&
      profile.phone &&
      profile.phone_verified
    ) {
      await getSmsProvider().sendSms(profile.phone, GENERIC_SMS_TEXT);
    }
  } catch {
    // External delivery failure must never interrupt reviewer actions or expose details.
    console.error("[ReportNotification] External notification delivery failed.");
  }
}
