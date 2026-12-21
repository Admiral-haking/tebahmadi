import { describe, expect, it } from "vitest";
import { settingsSchema } from "./config";

describe("Telegram image quality",()=>{
  it("defaults to 85 and accepts a configured JPEG quality",()=>{
    expect(settingsSchema.parse({}).imageQuality).toBe(85);
    expect(settingsSchema.parse({imageQuality:70}).imageQuality).toBe(70);
  });
  it("rejects values outside the supported JPEG quality range",()=>{
    expect(settingsSchema.safeParse({imageQuality:0}).success).toBe(false);
    expect(settingsSchema.safeParse({imageQuality:101}).success).toBe(false);
  });
});
