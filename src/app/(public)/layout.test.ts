import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("public layout external script policy", () => {
  it("does not load third-party chat scripts", () => {
    const source = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");

    expect(source).not.toContain("dartamas");
    expect(source).not.toContain("goftino");
    expect(existsSync(new URL("../../../public/goftino.js", import.meta.url))).toBe(false);
  });
});
