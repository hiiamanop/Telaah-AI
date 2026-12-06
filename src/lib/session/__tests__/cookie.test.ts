import { describe, expect, it } from "vitest";
import {
  SESSION_COOKIE_NAME,
  signOwnerCookie,
  verifyOwnerCookie,
} from "../cookie";

const OWNER = "11111111-1111-4111-8111-111111111111";
const SECRET = "test-secret";

describe("owner cookie", () => {
  it("signs and verifies an owner ID", () => {
    const value = signOwnerCookie(OWNER, SECRET);
    expect(verifyOwnerCookie(value, SECRET)).toBe(OWNER);
  });

  it("rejects a tampered owner ID", () => {
    const value = signOwnerCookie(OWNER, SECRET);
    const [id, signature] = value.split(".");
    expect(verifyOwnerCookie(`${id}.${signature}x`, SECRET)).toBeNull();
  });

  it("rejects a different owner ID with the same signature", () => {
    const value = signOwnerCookie(OWNER, SECRET);
    const signature = value.split(".")[1];
    const otherOwner = "22222222-2222-4222-8222-222222222222";
    expect(verifyOwnerCookie(`${otherOwner}.${signature}`, SECRET)).toBeNull();
  });

  it("rejects malformed and missing values", () => {
    expect(verifyOwnerCookie(undefined, SECRET)).toBeNull();
    expect(verifyOwnerCookie("", SECRET)).toBeNull();
    expect(verifyOwnerCookie("not-a-signed-value", SECRET)).toBeNull();
  });

  it("uses the expected cookie name", () => {
    expect(SESSION_COOKIE_NAME).toBe("telaah_owner");
  });
});
