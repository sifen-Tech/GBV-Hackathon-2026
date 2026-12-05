import assert from "node:assert/strict";
import test from "node:test";
import { syncVideoAudio, toggleVideoAudio } from "../src/components/feed/videoAudio.ts";

test("video starts muted while active", () => {
  const element = { muted: false, pauseCalls: 0, pause() { this.pauseCalls += 1; } };

  syncVideoAudio(element, true, true);

  assert.equal(element.muted, true);
  assert.equal(element.pauseCalls, 0);
});

test("active video respects the persisted unmuted preference", () => {
  const element = { muted: true, pauseCalls: 0, pause() { this.pauseCalls += 1; } };

  syncVideoAudio(element, true, false);

  assert.equal(element.muted, false);
  assert.equal(element.pauseCalls, 0);
});

test("inactive video is muted and paused when another clip becomes active", () => {
  const element = { muted: false, pauseCalls: 0, pause() { this.pauseCalls += 1; } };

  syncVideoAudio(element, false, false);

  assert.equal(element.muted, true);
  assert.equal(element.pauseCalls, 1);
});

test("user toggle updates the active media element synchronously", () => {
  const element = { muted: true, pauseCalls: 0, pause() { this.pauseCalls += 1; } };
  let toggleCalls = 0;

  toggleVideoAudio(element, true, true, () => {
    toggleCalls += 1;
  });

  assert.equal(element.muted, false);
  assert.equal(toggleCalls, 1);
});

test("inactive video cannot be unmuted by its control", () => {
  const element = { muted: true, pauseCalls: 0, pause() { this.pauseCalls += 1; } };
  let toggleCalls = 0;

  toggleVideoAudio(element, false, true, () => {
    toggleCalls += 1;
  });

  assert.equal(element.muted, true);
  assert.equal(toggleCalls, 0);
});
