import type { UUID } from "../glyphs/glyph-types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createUuid(): UUID {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("A secure UUID generator is not available in this environment.");
  }

  return globalThis.crypto.randomUUID();
}

export function assertUuid(value: string, fieldName: string): asserts value is UUID {
  if (!UUID_PATTERN.test(value)) {
    throw new Error(fieldName + " must be a valid UUID.");
  }
}

export function createIsoTimestamp(): string {
  return new Date().toISOString();
}
