import {describe,expect,it} from "vitest";
import {redundantNotification,orderPhotoIds} from "./notification-policy";
describe("Telegram notification policy",()=>{
  it("suppresses generic notifications accompanying a specific transition",()=>{
    const at=new Date();
    const events: Array<{kind: "created"|"pending"|"paid"|"status_changed";at:Date}>=[{kind:"created",at},{kind:"pending",at},{kind:"paid",at},{kind:"status_changed",at}];
    expect(redundantNotification("pending",at,events)).toBe(true);
    expect(redundantNotification("status_changed",at,events)).toBe(true);
    expect(redundantNotification("paid",at,events)).toBe(false);
    expect(redundantNotification("status_changed",at,events,undefined,{status_changed:1})).toBe(false);
    expect(redundantNotification("status_changed",new Date(+at+1000),events)).toBe(false);
  });
  it("uses the ordered variant's primary image for automatic notices",()=>{
    expect(orderPhotoIds(["a","b","a"],"c",false)).toEqual(["c"]);
    expect(orderPhotoIds(["a","b","a"],"c",true)).toEqual(["c","a","b"]);
    expect(orderPhotoIds([],undefined,true)).toEqual([]);
  });
});
