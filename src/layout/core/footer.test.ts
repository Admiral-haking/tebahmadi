import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function readFooterSource(): string {
  return readFileSync(new URL("./footer.tsx", import.meta.url), "utf8");
}

describe("footer trust badge", () => {
  it("keeps Zibal and eNAMAD badges isolated in the trust area", () => {
    const source = readFooterSource();

    expect(source).toContain('id="zibal"');
    expect(source).toContain("https://zibal.ir/trust/scripts/zibal-trust-v4.js");
    expect(source).toContain('strategy="afterInteractive"');
    expect(source).toContain("enamadImageSrc");
    expect(source).toContain("نماد اعتماد الکترونیکی طب احمدی");
    expect(source).toContain("flexWrap: \"wrap\"");
    expect(source).toContain("overflow: \"hidden\"");
  });
});
