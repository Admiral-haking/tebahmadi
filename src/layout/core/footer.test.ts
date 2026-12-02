import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function readFooterSource(): string {
  return readFileSync(new URL("./footer.tsx", import.meta.url), "utf8");
}

describe("footer trust badge", () => {
  it("mounts the official Zibal trust badge instead of the legacy trust seal", () => {
    const source = readFooterSource();

    expect(source).toContain('id="zibal"');
    expect(source).toContain("https://zibal.ir/trust/scripts/zibal-trust-v4.js");
    expect(source).toContain('strategy="afterInteractive"');
    expect(source).not.toContain("trustseal.enamad.ir");
    expect(source).not.toContain("enamadImageSrc");
  });
});
