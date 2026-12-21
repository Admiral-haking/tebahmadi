import { describe, expect, it } from "vitest";
import { campaignFocus, shouldOpenRewardPicker } from "./reward-focus";

describe("campaign reward navigation", () => {
  it("accepts only a single valid campaign slug", () => {
    expect(campaignFocus("yalda")).toBe("yalda");
    for (const value of ["../admin", "", ["yalda"], null]) expect(campaignFocus(value)).toBeUndefined();
  });
  it("opens only the requested campaign with available choices", () => {
    expect(shouldOpenRewardPicker("yalda", "yalda", 2)).toBe(true);
    expect(shouldOpenRewardPicker("yalda", "other", 2)).toBe(false);
    expect(shouldOpenRewardPicker("yalda", "yalda", 0)).toBe(false);
    expect(shouldOpenRewardPicker(undefined, "yalda", 2)).toBe(false);
  });
});
