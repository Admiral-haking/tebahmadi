import {it,expect} from "vitest";
import {reportPeriod} from "./report";
it("includes the full last Tehran business day",()=>{
 const range=reportPeriod.parse({start:"2026-12-21",end:"2026-12-21"});
 expect(range.from.toISOString()).toBe("2026-12-20T20:30:00.000Z");
 expect(range.until.toISOString()).toBe("2026-12-21T20:30:00.000Z");
});
it("blocks reversed and excessive ranges",()=>{
 for(const end of ["2025-12-31","2026-12-31"])expect(reportPeriod.safeParse({start:"2026-01-01",end}).success).toBe(false);
});
