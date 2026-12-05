export type IncidentCategory =
  | "physical_violence"
  | "sexual_violence"
  | "emotional_abuse"
  | "economic_abuse"
  | "gender_discrimination"
  | "something_else";

export type YesNoNotSure = "yes" | "no" | "not_sure";

export type ScreeningOutcome = "potential_gbv" | "not_within_scope" | "unclear";

export interface ScreeningAnswers {
  q1_category: IncidentCategory;
  q2_unwanted_or_harmful: YesNoNotSure;
  q3_force_or_power_abuse: YesNoNotSure;
  q4_gender_connected: YesNoNotSure;
  q5_safety_dignity_impact: YesNoNotSure;
  q6_brief_description?: string;
}

export interface ScreeningResult {
  outcome: ScreeningOutcome;
  needs_human_review: boolean;
  can_continue: boolean;
}

export const GBV_IN_SCOPE_CATEGORIES: readonly IncidentCategory[] = [
  "physical_violence",
  "sexual_violence",
  "emotional_abuse",
  "economic_abuse",
  "gender_discrimination",
] as const;

export const ALL_INCIDENT_CATEGORIES: readonly IncidentCategory[] = [
  ...GBV_IN_SCOPE_CATEGORIES,
  "something_else",
] as const;

export const YES_NO_NOT_SURE_OPTIONS: readonly YesNoNotSure[] = [
  "yes",
  "no",
  "not_sure",
] as const;

/**
 * Deterministic, rule-based GBV screening evaluation.
 *
 * Rules:
 * 1. Potential GBV:
 *    - Q1 is one of the first five GBV categories
 *    - AND Q2 is not "no" ("yes" or "not_sure")
 *    - AND at least one of Q3, Q4, Q5 is "yes"
 * 2. Not within scope:
 *    - Q2, Q3, Q4, and Q5 are ALL "no"
 * 3. Unclear (referred for human review; user may continue):
 *    - Everything else
 *
 * IMPORTANT:
 * - Free-text Q6 (`q6_brief_description`) is NEVER inspected or used to reject
 *   or classify any submission.
 * - Uncertainty ("not_sure") NEVER causes automatic rejection.
 * - The outcome only assesses whether the situation appears to fall within GBV
 *   categories; it never judges truthfulness or proves an incident occurred.
 */
export function evaluateGbvScreening(answers: ScreeningAnswers): ScreeningResult {
  const q1InGbvCategories = (
    GBV_IN_SCOPE_CATEGORIES as readonly string[]
  ).includes(answers.q1_category);

  const q2NotNo = answers.q2_unwanted_or_harmful !== "no";

  const hasCoreYes =
    answers.q3_force_or_power_abuse === "yes" ||
    answers.q4_gender_connected === "yes" ||
    answers.q5_safety_dignity_impact === "yes";

  if (q1InGbvCategories && q2NotNo && hasCoreYes) {
    return {
      outcome: "potential_gbv",
      needs_human_review: false,
      can_continue: true,
    };
  }

  const allNo =
    answers.q2_unwanted_or_harmful === "no" &&
    answers.q3_force_or_power_abuse === "no" &&
    answers.q4_gender_connected === "no" &&
    answers.q5_safety_dignity_impact === "no";

  if (allNo) {
    return {
      outcome: "not_within_scope",
      needs_human_review: false,
      can_continue: false,
    };
  }

  return {
    outcome: "unclear",
    needs_human_review: true,
    can_continue: true,
  };
}

export function validateScreeningAnswers(
  raw: unknown,
): { ok: true; answers: ScreeningAnswers } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, message: "Screening answers are required." };
  }

  const input = raw as Record<string, unknown>;

  if (
    typeof input.q1_category !== "string" ||
    !(ALL_INCIDENT_CATEGORIES as readonly string[]).includes(input.q1_category)
  ) {
    return { ok: false, message: "Please select what happened in question 1." };
  }

  const checkChoice = (val: unknown, label: string): val is YesNoNotSure =>
    typeof val === "string" &&
    (YES_NO_NOT_SURE_OPTIONS as readonly string[]).includes(val);

  if (!checkChoice(input.q2_unwanted_or_harmful, "q2")) {
    return { ok: false, message: "Please answer question 2." };
  }
  if (!checkChoice(input.q3_force_or_power_abuse, "q3")) {
    return { ok: false, message: "Please answer question 3." };
  }
  if (!checkChoice(input.q4_gender_connected, "q4")) {
    return { ok: false, message: "Please answer question 4." };
  }
  if (!checkChoice(input.q5_safety_dignity_impact, "q5")) {
    return { ok: false, message: "Please answer question 5." };
  }

  const brief =
    typeof input.q6_brief_description === "string"
      ? input.q6_brief_description.trim().slice(0, 2000)
      : "";

  return {
    ok: true,
    answers: {
      q1_category: input.q1_category as IncidentCategory,
      q2_unwanted_or_harmful: input.q2_unwanted_or_harmful,
      q3_force_or_power_abuse: input.q3_force_or_power_abuse,
      q4_gender_connected: input.q4_gender_connected,
      q5_safety_dignity_impact: input.q5_safety_dignity_impact,
      q6_brief_description: brief,
    },
  };
}
