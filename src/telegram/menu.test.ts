import { describe, expect, it } from "vitest";
import { commandDefinitions, menuKeyboard, parseMenuCallback } from "./menu";

const labels=(page:Parameters<typeof menuKeyboard>[1],role:Parameters<typeof menuKeyboard>[0],group=false)=>
  menuKeyboard(role,page,group).inline_keyboard.flat().map(button=>button.text);

describe("Telegram Persian menu",()=>{
  it("publishes Persian command descriptions with Telegram-safe command names",()=>{
    expect(commandDefinitions.length).toBeGreaterThan(10);
    for(const command of commandDefinitions) {
      expect(command.command).toMatch(/^[a-z0-9_]{1,32}$/);
      expect(command.description).toMatch(/[آ-ی]/);
      expect(command.description.length).toBeLessThanOrEqual(256);
    }
  });

  it("shows navigation and common order actions to viewers",()=>{
    expect(labels("home","viewer")).toEqual(expect.arrayContaining(["🛍 سفارش‌ها","📦 آماده‌سازی","🚚 مرسوله‌های تاپین","🔎 جست‌وجوی سریع","📊 گزارش‌ها","❔ راهنما"]));
    expect(labels("orders","viewer")).toEqual(expect.arrayContaining(["🛍 سفارش‌های اخیر","⏳ در انتظار پرداخت","✅ پرداخت‌شده","جزئیات سفارش","جست‌وجوی کالا"]));
    expect(labels("orders","viewer")).toEqual(expect.arrayContaining(["📬 تحویل‌شده","لغوشده","بازپرداخت‌شده"]));
  });

  it("hides packing actions from private viewers but keeps the shared group controls visible",()=>{
    const privateLabels=labels("fulfillment","viewer");
    const groupLabels=labels("fulfillment","viewer",true);
    expect(privateLabels).toContain("صف آماده‌سازی");
    expect(privateLabels).not.toEqual(expect.arrayContaining(["چک‌لیست بسته‌بندی","شروع بسته‌بندی","تکمیل بسته‌بندی","ثبت رهگیری"]));
    expect(groupLabels).toEqual(expect.arrayContaining(["چک‌لیست بسته‌بندی","شروع آماده‌سازی","شروع بسته‌بندی","تکمیل بسته‌بندی","ثبت کد رهگیری"]));
    expect(privateLabels).not.toContain("شروع آماده‌سازی");
  });

  it("shows packer actions without exposing operator-only actions",()=>{
    const fulfillment=labels("fulfillment","packer");
    const help=labels("help","packer");
    expect(fulfillment).toEqual(expect.arrayContaining(["چک‌لیست بسته‌بندی","شروع آماده‌سازی","شروع بسته‌بندی","تکمیل بسته‌بندی","ثبت کد رهگیری"]));
    expect(help).not.toContain("مدیریت کاربران");
  });

  it("parses only allowlisted menu page and action callback data",()=>{
    expect(parseMenuCallback("menu:page:orders")).toEqual({page:"orders"});
    expect(parseMenuCallback("menu:action:track")).toEqual({action:"track"});
    expect(parseMenuCallback("menu:action:settings")).toEqual({action:"settings"});
    expect(parseMenuCallback("menu:list:orders:2")).toEqual({list:"orders",pageNumber:2});
    expect(parseMenuCallback("menu:list:packing:0")).toEqual({list:"packing",pageNumber:0});
    expect(parseMenuCallback("menu:list:delivered:0")).toEqual({list:"delivered",pageNumber:0});
    expect(parseMenuCallback("menu:list:canceled:0")).toEqual({list:"canceled",pageNumber:0});
    expect(parseMenuCallback("menu:page:unknown")).toBeNull();
    expect(parseMenuCallback("menu:action:run_shell")).toBeNull();
    expect(parseMenuCallback("x".repeat(65))).toBeNull();
  });
});
