import { describe, expect, it } from "vitest";
import { parsePublicEnvironment } from "../../src/lib/env";
import { workspaceRoutes } from "../../src/lib/routes";

describe("public environment", () => {
  it("uses the project name when no public name is configured", () => {
    expect(parsePublicEnvironment({}).appName).toBe("MyHandwriting");
  });

  it("rejects an explicitly empty project name", () => {
    expect(() => parsePublicEnvironment({ NEXT_PUBLIC_APP_NAME: " " })).toThrow(
      "NEXT_PUBLIC_APP_NAME must not be empty.",
    );
  });
});

describe("workspace routes", () => {
  it("contains all six documented destinations without duplicate paths", () => {
    const paths = workspaceRoutes.map((route) => route.href);

    expect(paths).toHaveLength(6);
    expect(new Set(paths).size).toBe(6);
    expect(paths).toEqual([
      "/dashboard",
      "/collect",
      "/library",
      "/studio",
      "/fonts",
      "/settings",
    ]);
  });
});
