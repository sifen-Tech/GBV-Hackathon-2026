import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateGbvScreening,
  validateScreeningAnswers,
  type ScreeningAnswers,
} from "./reportScreening";

test("returns potential_gbv when Q1 is in first 5, Q2 is yes, and at least one of Q3/Q4/Q5 is yes", () => {
  const result = evaluateGbvScreening({
    q1_category: "physical_violence",
    q2_unwanted_or_harmful: "yes",
    q3_force_or_power_abuse: "yes",
    q4_gender_connected: "no",
    q5_safety_dignity_impact: "no",
  });

  assert.equal(result.outcome, "potential_gbv");
  assert.equal(result.needs_human_review, false);
  assert.equal(result.can_continue, true);
});

test("returns potential_gbv when Q2 is not_sure and Q5 is yes", () => {
  const result = evaluateGbvScreening({
    q1_category: "economic_abuse",
    q2_unwanted_or_harmful: "not_sure",
    q3_force_or_power_abuse: "no",
    q4_gender_connected: "no",
    q5_safety_dignity_impact: "yes",
  });

  assert.equal(result.outcome, "potential_gbv");
  assert.equal(result.needs_human_review, false);
  assert.equal(result.can_continue, true);
});

test("returns not_within_scope only when Q2, Q3, Q4, and Q5 are all no", () => {
  const result = evaluateGbvScreening({
    q1_category: "physical_violence",
    q2_unwanted_or_harmful: "no",
    q3_force_or_power_abuse: "no",
    q4_gender_connected: "no",
    q5_safety_dignity_impact: "no",
  });

  assert.equal(result.outcome, "not_within_scope");
  assert.equal(result.needs_human_review, false);
  assert.equal(result.can_continue, false);
});

test("uncertainty (not_sure) never causes rejection", () => {
  const result = evaluateGbvScreening({
    q1_category: "something_else",
    q2_unwanted_or_harmful: "not_sure",
    q3_force_or_power_abuse: "not_sure",
    q4_gender_connected: "not_sure",
    q5_safety_dignity_impact: "not_sure",
  });

  assert.equal(result.outcome, "unclear");
  assert.equal(result.needs_human_review, true);
  assert.equal(result.can_continue, true);
});

test("Q1 something_else with yes answers yields unclear and needs_human_review", () => {
  const result = evaluateGbvScreening({
    q1_category: "something_else",
    q2_unwanted_or_harmful: "yes",
    q3_force_or_power_abuse: "yes",
    q4_gender_connected: "yes",
    q5_safety_dignity_impact: "yes",
  });

  assert.equal(result.outcome, "unclear");
  assert.equal(result.needs_human_review, true);
  assert.equal(result.can_continue, true);
});

test("Q2 no with some Q3/Q4/Q5 yes or not_sure yields unclear instead of rejection", () => {
  const result = evaluateGbvScreening({
    q1_category: "sexual_violence",
    q2_unwanted_or_harmful: "no",
    q3_force_or_power_abuse: "yes",
    q4_gender_connected: "no",
    q5_safety_dignity_impact: "no",
  });

  assert.equal(result.outcome, "unclear");
  assert.equal(result.needs_human_review, true);
  assert.equal(result.can_continue, true);
});

test("free-text Q6 never alters screening outcome", () => {
  const base: ScreeningAnswers = {
    q1_category: "emotional_abuse",
    q2_unwanted_or_harmful: "yes",
    q3_force_or_power_abuse: "no",
    q4_gender_connected: "yes",
    q5_safety_dignity_impact: "not_sure",
  };

  const withEmpty = evaluateGbvScreening({ ...base, q6_brief_description: "" });
  const withKeywords = evaluateGbvScreening({
    ...base,
    q6_brief_description: "unrelated test false joke nothing happened",
  });

  assert.deepEqual(withEmpty, withKeywords);
  assert.equal(withKeywords.outcome, "potential_gbv");
});

test("validateScreeningAnswers accepts valid input and rejects missing required choices", () => {
  const valid = validateScreeningAnswers({
    q1_category: "gender_discrimination",
    q2_unwanted_or_harmful: "yes",
    q3_force_or_power_abuse: "not_sure",
    q4_gender_connected: "yes",
    q5_safety_dignity_impact: "no",
    q6_brief_description: "  Brief note  ",
  });

  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.answers.q6_brief_description, "Brief note");
  }

  const invalid = validateScreeningAnswers({
    q1_category: "invalid_option",
    q2_unwanted_or_harmful: "yes",
    q3_force_or_power_abuse: "yes",
    q4_gender_connected: "yes",
    q5_safety_dignity_impact: "yes",
  });

  assert.equal(invalid.ok, false);
});
