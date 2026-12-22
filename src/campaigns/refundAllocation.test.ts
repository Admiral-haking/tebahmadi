import {expect,it} from "vitest";
import {allocateRefund} from "./refundAllocation";
it("reconciles partial line and shipping amounts against historical caps",()=>{
  const lines=[{lineTotal:90},{lineTotal:0}];
  expect(allocateRefund([{line:0,amount:10},{line:"shipping",amount:5}],15,lines,5,{0:80})).toEqual({0:90,shipping:5});
  for(const [line,amount] of [[0,11],[1,1],[9,1]])
    expect(()=>allocateRefund([{line,amount}],amount,lines,5,{0:80})).toThrow();
  expect(()=>allocateRefund([{line:0,amount:10}],11,lines,5)).toThrow();
});
it("requires review when an earlier allocation already exceeds a paid line", () => {
  expect(() => allocateRefund([{ line: 1, amount: 5 }], 5,
    [{ lineTotal: 50 }, { lineTotal: 100 }], 10, { 0: 51 })).toThrow("INVALID_ALLOCATION");
});
