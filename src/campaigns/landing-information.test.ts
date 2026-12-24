import { describe, expect, it } from "vitest";
import { landingInformationSchema } from "./landing-information";
import { selectYaldaLanding } from "./yalda-publication";
import { yalda } from "./__fixtures__/yalda";

describe("landing information", () => {
  it("validates bounded, plain-text terms and FAQ", () => {
    expect(landingInformationSchema.safeParse({ terms: ["شرط"], faq: [{ question: "پرسش", answer: "پاسخ" }] }).success).toBe(true);
    expect(landingInformationSchema.safeParse({ terms: [""], faq: [] }).success).toBe(false);
    expect(landingInformationSchema.safeParse({ terms: [], faq: [{ question: "", answer: "پاسخ" }] }).success).toBe(false);
  });
  it("includes only configured information in the public landing projection", () => {
    const information = { terms: ["شرط"], faq: [{ question: "پرسش", answer: "پاسخ" }] };
    const data = { ...yalda, information, start: "2026-12-21T10:00:00Z", end: "2026-12-21T20:00:00Z" };
    const pool = { _id: "yalda_1", enabled: true, remaining: 100, checkout: { priority: 1 }, data };
    expect(selectYaldaLanding([pool], new Date("2026-12-21T12:00:00Z"))?.information).toEqual(information);
  });
});
