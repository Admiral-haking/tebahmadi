import {describe,expect,it} from "vitest";
import {styleTelegramKeyboard} from "./keyboard-style";
describe("Telegram keyboard styles",()=>{
  it("styles actions without changing navigation or explicit styles",()=>{
    const body={reply_markup:{inline_keyboard:[[
      {text:"✅ تأیید",callback_data:"a"},{text:"🗑 حذف",callback_data:"b"},
      {text:"بازگشت",callback_data:"menu:page:home"},{text:"🔎 جست‌وجو",callback_data:"c",style:"success"},
    ]]}};
    const result=styleTelegramKeyboard(body) as typeof body;
    expect(result.reply_markup.inline_keyboard[0]).toEqual([
      {text:"✅ تأیید",callback_data:"a",style:"success"},{text:"🗑 حذف",callback_data:"b",style:"danger"},
      {text:"بازگشت",callback_data:"menu:page:home"},{text:"🔎 جست‌وجو",callback_data:"c",style:"success"},
    ]);
    expect(body.reply_markup.inline_keyboard[0][0]).not.toHaveProperty("style");
  });
  it("leaves force replies and unrelated payloads unchanged",()=>{
    const body={reply_markup:{force_reply:true}};
    expect(styleTelegramKeyboard(body)).toBe(body);
  });
});
