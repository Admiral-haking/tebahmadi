import {expect,it} from "vitest";
import {csvCell,csvRows} from "./csv";
it("quotes CSV values and neutralizes spreadsheet formulas",()=>{
 expect(csvCell('=1+1')).toBe('"\'=1+1"');
 expect(csvCell('  @SUM(A1:A2)')).toBe('"\'  @SUM(A1:A2)"');
 expect(csvCell('-12')).toBe('"\'-12"');
 expect(csvCell('name,"gift"')).toBe('"name,""gift"""');
 expect(csvRows([["a","b"],[1,2]])).toBe('"a","b"\r\n"1","2"');
});
