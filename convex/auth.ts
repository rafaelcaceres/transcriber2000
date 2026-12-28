import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";

function matches(password: string) {
  const expected = process.env.APP_PASSWORD;
  // Fail closed: without a configured password, nobody gets in.
  if (!expected || password.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= password.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

// Every public function must call this first (see tests/auth.test.ts).
export function requirePassword(password: string) {
  if (!matches(password)) throw new ConvexError("Senha inválida.");
}

export const check = query({
  args: { password: v.string() },
  returns: v.boolean(),
  handler: async (_ctx, { password }) => matches(password),
});
