import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function readFooterSource(): string {
  return readFileSync(new URL("./footer.tsx", import.meta.url), "utf8");
}

function readZibalBadgeSource(): string {
  return readFileSync(new URL("./zibal-trust-badge.tsx", import.meta.url), "utf8");
}

describe("footer trust badge", () => {
  it("keeps Zibal and eNAMAD badges isolated in the trust area", () => {
    const source = readFooterSource();
    const zibalSource = readZibalBadgeSource();

    expect(source).toContain("<ZibalTrustBadge />");
    expect(source).not.toContain("next/script");
    expect(zibalSource).toContain('id="zibal"');
    expect(zibalSource).toContain("https://zibal.ir/trust/scripts/zibal-trust-v4.js");
    expect(zibalSource).toContain("document.createElement(\"script\")");
    expect(zibalSource).toContain("container.appendChild(script)");
    expect(source).toContain("enamadImageSrc");
    expect(source).toContain("نماد اعتماد الکترونیکی طب احمدی");
    expect(source).toContain("flexWrap: \"wrap\"");
    expect(source).toContain("overflow: \"hidden\"");
  });
});
