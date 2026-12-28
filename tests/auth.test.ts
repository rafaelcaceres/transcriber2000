import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { check } from "../convex/auth";

type Registered = {
  isPublic?: boolean;
  _handler: (ctx: unknown, args: { password: string }) => Promise<unknown>;
};
const verify = (password: string) => (check as unknown as Registered)._handler({}, { password });

test("accepts only the configured password", async () => {
  process.env.APP_PASSWORD = "correct";
  assert.equal(await verify("correct"), true);
  assert.equal(await verify("wrong!!"), false);
  assert.equal(await verify(""), false);
  delete process.env.APP_PASSWORD;
  assert.equal(await verify(""), false);
  assert.equal(await verify("undefined"), false);
});

test("every public function rejects a wrong password before doing anything", async () => {
  process.env.APP_PASSWORD = "correct";
  // Any use of ctx before the password check fails with a different error.
  const ctx = new Proxy({}, { get() { throw new Error("ctx used before the password check"); } });
  const checked: string[] = [];
  const dir = new URL("../convex/", import.meta.url);
  for (const file of readdirSync(dir).filter(f => f.endsWith(".ts") && !f.endsWith(".d.ts"))) {
    for (const [name, fn] of Object.entries(await import(new URL(file, dir).href))) {
      if (!(fn as Registered)?.isPublic || fn === check) continue;
      await assert.rejects((async () => (fn as Registered)._handler(ctx, { password: "wrong!!" }))(),
        /Senha inválida/, `${file}:${name}`);
      checked.push(name);
    }
  }
  assert.deepEqual(checked.sort(), ["balance", "createTranscription", "createYoutube",
    "deleteTranscription", "generateUploadUrl", "getTranscription", "listTranscriptions"]);
});
