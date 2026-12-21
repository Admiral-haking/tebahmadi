import { expect, it } from "vitest";
import { poemBatch } from "./poemSettings";

const row={number:1,version:0,enabled:true,reflection:" امید "};
it("accepts trimmed editorial settings and rejects conflicting or fabricated poem data",()=>{
  expect(poemBatch.parse([row])[0].reflection).toBe("امید");
  for(const rows of [[],[row,row],[{...row,lines:["fake"]}],[{...row,version:-1}],[{...row,number:496}]]){
    expect(poemBatch.safeParse(rows).success).toBe(false);
  }
});
