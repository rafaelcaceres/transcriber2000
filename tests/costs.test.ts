import assert from "node:assert/strict";
import test from "node:test";
import { estimateUsd, reportedCredits, SCRIBE_USD_PER_HOUR } from "../convex/costs";

test("estimates by the second, preserving small amounts", () => {
  assert.equal(estimateUsd(7146.636, SCRIBE_USD_PER_HOUR)?.toFixed(2), "0.40");
  assert.equal(estimateUsd(3600, 0.27), 0.27);
  assert.equal(estimateUsd(undefined, 0.2), undefined);
  assert.ok(estimateUsd(1, 0.2)! > 0);
});

test("distinguishes missing credits from zero", () => {
  for (const value of [null, "", " ", "-5", "NaN"]) assert.equal(reportedCredits(value), undefined);
  assert.equal(reportedCredits("0"), 0);
  assert.equal(reportedCredits("2184"), 2184);
});

test("compares both models for the selected recording", async () => {
  const { models } = await import("../convex/costs");
  const { formatUSD } = await import("../src/lib/formatUSD");
  const seconds = 7146.68;
  assert.equal(formatUSD(estimateUsd(seconds, models.scribe_v3.rate)).replace(/\s/g," "), "US$ 0,40");
  assert.equal(formatUSD(estimateUsd(seconds, models["gpt-transcribe"].rate)).replace(/\s/g," "), "US$ 0,54");
  assert.equal(formatUSD(undefined), "Indisponível");
  assert.equal(formatUSD(0.002), "< US$ 0,01");
});
