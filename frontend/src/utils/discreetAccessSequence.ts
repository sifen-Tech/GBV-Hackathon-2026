export const ACTION_SEQUENCE_STORAGE_KEY = "kora.action-sequence.v2";
export const LEGACY_ACTION_SEQUENCE_STORAGE_KEY = "kora.action-sequence.v1";

export const ACTION_SEQUENCE_ACTIONS = [
  "like",
  "share",
  "next-video",
  "save",
] as const;

export type ActionSequenceAction =
  (typeof ACTION_SEQUENCE_ACTIONS)[number];

export type ActionSequenceStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

export interface ActionSequenceVerifier {
  version: 2;
  length: number;
  salt: string;
  digest: string;
}

export const MIN_ACTION_SEQUENCE_LENGTH = 3;
export const MAX_ACTION_SEQUENCE_LENGTH = ACTION_SEQUENCE_ACTIONS.length;
const PBKDF2_ITERATIONS = 120_000;
const SALT_LENGTH = 16;
const DIGEST_LENGTH = 32;
const encoder = new TextEncoder();

export function isActionSequenceAction(
  value: string,
): value is ActionSequenceAction {
  return ACTION_SEQUENCE_ACTIONS.some((action) => action === value);
}

export function isValidActionSequence(
  actions: readonly string[],
): actions is ActionSequenceAction[] {
  return (
    actions.length >= MIN_ACTION_SEQUENCE_LENGTH &&
    actions.length <= MAX_ACTION_SEQUENCE_LENGTH &&
    actions.every(isActionSequenceAction) &&
    new Set(actions).size === actions.length
  );
}

function getCrypto(provider: Crypto | null): Crypto {
  if (!provider?.subtle || !provider.getRandomValues) {
    throw new Error("Web Crypto is unavailable.");
  }
  return provider;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(value: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function isActionSequenceVerifier(
  value: unknown,
): value is ActionSequenceVerifier {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  const salt = typeof candidate.salt === "string" ? hexToBytes(candidate.salt) : null;
  const digest =
    typeof candidate.digest === "string" ? hexToBytes(candidate.digest) : null;

  return (
    candidate.version === 2 &&
    (candidate.length === 3 || candidate.length === 4) &&
    salt?.length === SALT_LENGTH &&
    digest?.length === DIGEST_LENGTH
  );
}

async function deriveDigest(
  actions: readonly ActionSequenceAction[],
  salt: Uint8Array,
  provider: Crypto,
): Promise<Uint8Array> {
  const key = await provider.subtle.importKey(
    "raw",
    encoder.encode(actions.join("|")),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await provider.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    key,
    DIGEST_LENGTH * 8,
  );
  return new Uint8Array(derived);
}

async function createVerifier(
  actions: readonly ActionSequenceAction[],
  provider: Crypto,
): Promise<ActionSequenceVerifier> {
  const salt = provider.getRandomValues(new Uint8Array(SALT_LENGTH));
  const digest = await deriveDigest(actions, salt, provider);
  return {
    version: 2,
    length: actions.length,
    salt: bytesToHex(salt),
    digest: bytesToHex(digest),
  };
}

let defaultLoadInFlight:
  | Promise<{ verifier: ActionSequenceVerifier | null; error: Error | null }>
  | null = null;

export function loadActionSequence(
  storage?: ActionSequenceStorage,
  cryptoProvider: Crypto | null = globalThis.crypto,
): Promise<{ verifier: ActionSequenceVerifier | null; error: Error | null }> {
  if (storage) return loadActionSequenceFromStorage(storage, cryptoProvider);
  if (defaultLoadInFlight) return defaultLoadInFlight;

  defaultLoadInFlight = loadActionSequenceFromStorage(
    undefined,
    cryptoProvider,
  ).finally(() => {
    defaultLoadInFlight = null;
  });
  return defaultLoadInFlight;
}

async function loadActionSequenceFromStorage(
  storage?: ActionSequenceStorage,
  cryptoProvider: Crypto | null = globalThis.crypto,
): Promise<{ verifier: ActionSequenceVerifier | null; error: Error | null }> {
  let targetStorage: ActionSequenceStorage;
  let saved: string | null;
  let legacy: string | null;
  let invalidSavedValue = false;

  try {
    targetStorage = storage ?? window.localStorage;
    saved = targetStorage.getItem(ACTION_SEQUENCE_STORAGE_KEY);
    if (saved !== null) {
      try {
        const parsed: unknown = JSON.parse(saved);
        if (isActionSequenceVerifier(parsed)) {
          return { verifier: parsed, error: null };
        }
      } catch {
        // Invalid stored data is removed below.
      }

      targetStorage.removeItem(ACTION_SEQUENCE_STORAGE_KEY);
      invalidSavedValue = true;
    }

    legacy = targetStorage.getItem(LEGACY_ACTION_SEQUENCE_STORAGE_KEY);
    if (legacy === null) {
      return {
        verifier: null,
        error: invalidSavedValue
          ? new Error("Saved preferences were invalid and have been cleared.")
          : null,
      };
    }

    targetStorage.removeItem(LEGACY_ACTION_SEQUENCE_STORAGE_KEY);
  } catch (error) {
    return {
      verifier: null,
      error:
        error instanceof Error
          ? error
          : new Error("Preferences could not be accessed."),
    };
  }

  const legacyActions = legacy.split(",");
  if (!isValidActionSequence(legacyActions)) {
    return {
      verifier: null,
      error: new Error("Old preferences were invalid and have been cleared."),
    };
  }

  try {
    const verifier = await createVerifier(
      legacyActions,
      getCrypto(cryptoProvider),
    );
    targetStorage.setItem(ACTION_SEQUENCE_STORAGE_KEY, JSON.stringify(verifier));
    return { verifier, error: null };
  } catch (error) {
    return {
      verifier: null,
      error:
        error instanceof Error
          ? error
          : new Error("Preferences could not be migrated."),
    };
  }
}

export async function saveActionSequence(
  storage: ActionSequenceStorage,
  actions: readonly string[],
  cryptoProvider: Crypto | null = globalThis.crypto,
): Promise<void> {
  if (!isValidActionSequence(actions)) {
    throw new Error("Choose three or four different actions.");
  }

  storage.removeItem(LEGACY_ACTION_SEQUENCE_STORAGE_KEY);
  const verifier = await createVerifier(actions, getCrypto(cryptoProvider));
  storage.setItem(ACTION_SEQUENCE_STORAGE_KEY, JSON.stringify(verifier));
}

export async function matchesActionSequence(
  verifier: ActionSequenceVerifier,
  candidate: readonly ActionSequenceAction[],
  cryptoProvider: Crypto | null = globalThis.crypto,
): Promise<boolean> {
  if (
    candidate.length !== verifier.length ||
    !isValidActionSequence(candidate)
  ) {
    return false;
  }

  const provider = getCrypto(cryptoProvider);
  const salt = hexToBytes(verifier.salt);
  const expected = hexToBytes(verifier.digest);
  if (!salt || !expected) return false;

  const actual = await deriveDigest(candidate, salt, provider);
  if (actual.length !== expected.length) return false;

  let difference = 0;
  for (let index = 0; index < actual.length; index += 1) {
    difference |= actual[index] ^ expected[index];
  }
  return difference === 0;
}

export function clearActionSequence(storage: ActionSequenceStorage): void {
  storage.removeItem(LEGACY_ACTION_SEQUENCE_STORAGE_KEY);
  storage.removeItem(ACTION_SEQUENCE_STORAGE_KEY);
}
