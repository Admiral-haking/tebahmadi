import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptToken, encryptToken, settingsSchema } from "./config";
import { retryDelay, telegram, TelegramError } from "./api";
import { checklistHash, checklistLabels } from "./checklist";
import { reportWindows } from "./reports";

afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("Telegram security and operations",()=>{
  it("authenticates encrypted tokens and rejects tampering",()=>{
    vi.stubEnv("TELEGRAM_ENCRYPTION_KEY",Buffer.alloc(32,7).toString("base64"));
    const encrypted=encryptToken("123:example");
    expect(encrypted).not.toContain("example");
    expect(decryptToken(encrypted)).toBe("123:example");
    const parts=encrypted.split(".");parts[2]=Buffer.from("changed").toString("base64");
    expect(()=>decryptToken(parts.join("."))).toThrow();
  });
  it("decrypts with a previous key during rotation and encrypts with the current key",()=>{
    const old=Buffer.alloc(32,7).toString("base64"), current=Buffer.alloc(32,8).toString("base64");
    vi.stubEnv("TELEGRAM_ENCRYPTION_KEY",old);
    const encrypted=encryptToken("123:example");
    vi.stubEnv("TELEGRAM_ENCRYPTION_KEY",current);
    vi.stubEnv("TELEGRAM_PREVIOUS_ENCRYPTION_KEYS",old);
    expect(decryptToken(encrypted)).toBe("123:example");
    const rotated=encryptToken(decryptToken(encrypted));
    vi.stubEnv("TELEGRAM_PREVIOUS_ENCRYPTION_KEYS","");
    expect(decryptToken(rotated)).toBe("123:example");
    expect(()=>decryptToken(encrypted)).toThrow();
  });
  it("rejects enabled settings without destinations and invalid routing",()=>{
    expect(settingsSchema.safeParse({enabled:true}).success).toBe(false);
    expect(settingsSchema.safeParse({destinations:[{chatId:"-123"}],routes:{paid:2}}).success).toBe(false);
    expect(settingsSchema.safeParse({enabled:true,destinations:[{chatId:"-123",topicId:2}]}).success).toBe(true);
  });
  it("honors Telegram retry limits and sanitizes network errors",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockRejectedValue(Error("secret URL")));
    await expect(telegram("123:example","sendMessage",{})).rejects.toEqual(new TelegramError(503));
    expect(retryDelay(2,30)).toBe(30000);
  });
  it("changes checklist fingerprints when order contents change",()=>{
    const a=checklistLabels({_id:"1",lines:[{title:"عسل",qty:1}]});
    const b=checklistLabels({_id:"1",lines:[{title:"عسل",qty:2}]});
    expect(checklistHash(a)).not.toBe(checklistHash(b));
  });
  it("uses Tehran time for report scheduling",()=>{
    expect(reportWindows(new Date("2026-12-21T04:00:00Z"),9)).toHaveLength(0);
    expect(reportWindows(new Date("2026-12-21T06:00:00Z"),9)[0].period).toBe("daily");
  });
});
