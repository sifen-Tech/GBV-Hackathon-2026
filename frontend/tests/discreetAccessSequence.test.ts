import assert from "node:assert/strict";
import test from "node:test";
import {
  ACTION_SEQUENCE_STORAGE_KEY,
  clearActionSequence,
  LEGACY_ACTION_SEQUENCE_STORAGE_KEY,
  loadActionSequence,
  matchesActionSequence,
  saveActionSequence,
  type ActionSequenceStorage,
} from "../src/utils/discreetAccessSequence.ts";

class MemoryStorage implements ActionSequenceStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

test("stores only a salted verifier and supports replacement and disabling", async () => {
  const firstDevice = new MemoryStorage();
  const secondDevice = new MemoryStorage();
  const firstActions = ["like", "share", "next-video"];
  const secondActions = ["save", "next-video", "like"];

  await saveActionSequence(firstDevice, firstActions);
  await saveActionSequence(secondDevice, secondActions);

  const storedValue = firstDevice.getItem(ACTION_SEQUENCE_STORAGE_KEY);
  assert.ok(storedValue);
  assert.equal(storedValue.includes("like"), false);
  assert.equal(storedValue.includes("share"), false);
  assert.equal(firstDevice.getItem(LEGACY_ACTION_SEQUENCE_STORAGE_KEY), null);

  const firstVerifier = (await loadActionSequence(firstDevice)).verifier;
  const secondVerifier = (await loadActionSequence(secondDevice)).verifier;
  assert.ok(firstVerifier);
  assert.ok(secondVerifier);
  assert.equal(
    await matchesActionSequence(firstVerifier, firstActions),
    true,
  );
  assert.equal(
    await matchesActionSequence(firstVerifier, secondActions),
    false,
  );
  assert.equal(
    await matchesActionSequence(secondVerifier, secondActions),
    true,
  );

  const replacement = ["share", "save", "next-video"];
  await saveActionSequence(firstDevice, replacement);
  const replacementVerifier = (await loadActionSequence(firstDevice)).verifier;
  assert.ok(replacementVerifier);
  assert.equal(
    await matchesActionSequence(replacementVerifier, replacement),
    true,
  );
  assert.equal(
    await matchesActionSequence(replacementVerifier, firstActions),
    false,
  );
  assert.equal(
    await matchesActionSequence(secondVerifier, secondActions),
    true,
  );

  clearActionSequence(firstDevice);
  assert.equal((await loadActionSequence(firstDevice)).verifier, null);
  assert.equal(
    await matchesActionSequence(secondVerifier, secondActions),
    true,
  );
});

test("migrates and removes the legacy plaintext value", async () => {
  const storage = new MemoryStorage();
  const actions = ["like", "share", "next-video"];
  storage.setItem(LEGACY_ACTION_SEQUENCE_STORAGE_KEY, actions.join(","));

  const { verifier, error } = await loadActionSequence(storage);
  assert.equal(error, null);
  assert.ok(verifier);
  assert.equal(storage.getItem(LEGACY_ACTION_SEQUENCE_STORAGE_KEY), null);
  assert.equal(
    storage.getItem(ACTION_SEQUENCE_STORAGE_KEY)?.includes(actions.join(",")),
    false,
  );
  assert.equal(await matchesActionSequence(verifier, actions), true);
});

test("rejects invalid configurations and handles unavailable Web Crypto", async () => {
  const storage = new MemoryStorage();

  await assert.rejects(
    saveActionSequence(storage, ["like", "share"]),
    /Choose three or four different actions/,
  );
  await assert.rejects(
    saveActionSequence(storage, ["like", "share", "like"]),
    /Choose three or four different actions/,
  );
  await assert.rejects(
    saveActionSequence(storage, ["like", "share", "next-video"], null),
    /Web Crypto is unavailable/,
  );
  assert.equal(storage.getItem(ACTION_SEQUENCE_STORAGE_KEY), null);
});
