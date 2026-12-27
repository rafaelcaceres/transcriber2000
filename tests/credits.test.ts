import assert from "node:assert/strict";
import test from "node:test";
import { creditRate, creditForecast } from "../convex/costs";

test("weights Scribe credits by duration and ignores unrelated runs", () => {
  const rate = creditRate([
    {model: "scribe_v3", cost: {credits: 10, seconds: 10}},
    {model: "scribe_v3", cost: {credits: 20, seconds: 90}},
    {model: "gpt-transcribe", cost: {seconds: 10, credits: 15}},
    {model: "scribe_v3", cost: {seconds: 900}},
  ]);
  assert.equal(rate, 0.3);
  const estimate = creditForecast(100, 40, rate, 300);
  assert.equal(estimate.remaining, 60);
  assert.equal(estimate.percent, 40);
  assert.equal(estimate.estimated, 90);
  assert.equal(estimate.after, -30);
});

test("projects the example recording without charging or rounding hourly rates", () => {
  const seconds = 7146.636;
  const forecast = creditForecast(363000, 43710, 2184 / seconds, seconds);
  assert.equal(forecast.remaining, 319290);
  assert.equal(forecast.after, 317106);
  assert.equal(forecast.hours?.toFixed(1), "290.2");
});

test("missing history or duration does not imply free transcription", () => {
  assert.equal(creditRate([]), undefined);
  assert.equal(creditForecast(0, 10).percent, undefined);
  assert.equal(creditForecast(0, 10).remaining, 0);
  assert.equal(creditForecast(100, 40, undefined, 300).after, undefined);
  assert.equal(creditForecast(100, 40, 1).estimated, undefined);
});
