// SEC-007: emails with no-sign-in answer links say plainly that anyone with the links can answer.
import test from "node:test";
import assert from "node:assert/strict";
import { requestEmail } from "../lib/hive.js";
import { reviewEmail } from "../lib/review.js";

const W = "Anyone with these links can answer for your section.";
const card = { id: "2027GS/HB0001/Introduced", session: "2027GS", num: "HB0001", version: "Introduced", title: "T", ai: "{}", meta: "{}" };

test("Hive request emails (HTML and text) carry the new wording, not the old claim", () => {
  for (const reminder of [false, true]) {
    const m = requestEmail("https://x.test", "Tax", [{ card, req: { token: "a".repeat(40) } }], "poc", reminder);
    assert.ok(m.html.includes(W.replace("'", "'")), "HTML");
    assert.ok(m.text.includes(W), "text");
    assert.doesNotMatch(m.html + m.text, /To or CC line, can respond/);
    assert.doesNotMatch(m.html + m.text, /forward this email/i);
  }
});

test("Draft review emails (HTML and text) carry the same wording", () => {
  const m = reviewEmail("https://x.test", "Tax", { title: "Draft", fromRole: "drafter", from: "Jo" }, "b".repeat(40), { name: "Ann Smith" }, false);
  assert.ok(m.html.includes(W) && m.text.includes(W));
});
