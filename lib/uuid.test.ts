import { describe, expect, it } from "vitest";
import { UUID_V4 } from "@/lib/validators/common";
import { uuidv4 } from "./uuid";

describe("uuidv4", () => {
  it("genera UUID v4 válidos y distintos", () => {
    const a = uuidv4();
    expect(a).toMatch(UUID_V4);
    expect(uuidv4()).not.toBe(a);
  });
});
