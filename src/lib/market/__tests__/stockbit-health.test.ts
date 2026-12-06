import { describe, expect, it } from "vitest";
import { assessStockbitHealth } from "../stockbit-health";

const NOW = Date.parse("2026-12-06T09:00:00.000Z");

function iso(hours: number): string {
  return new Date(NOW + hours * 3600_000).toISOString();
}

describe("assessStockbitHealth", () => {
  it("reports a missing status", () => {
    expect(assessStockbitHealth(null, NOW).status).toBe("down");
  });

  it("reports an unconfigured session", () => {
    expect(
      assessStockbitHealth({ configured: false }, NOW).status
    ).toBe("not_configured");
  });

  it("reports an expired or logged-out session as down", () => {
    expect(
      assessStockbitHealth(
        { configured: true, logged_in: true, expired: true },
        NOW
      ).status
    ).toBe("down");
    expect(
      assessStockbitHealth(
        { configured: true, logged_in: false, expired: false },
        NOW
      ).status
    ).toBe("down");
  });

  it("treats an access-only session under 24h as degraded", () => {
    const result = assessStockbitHealth(
      {
        configured: true,
        logged_in: true,
        expired: false,
        access_expires_at: iso(23),
        refresh_expires_at: null,
      },
      NOW
    );
    expect(result.status).toBe("degraded");
    expect(result.detail).toContain("refresh token tidak tersedia");
  });

  it("treats a long-lived access-only session as ok", () => {
    expect(
      assessStockbitHealth(
        {
          configured: true,
          logged_in: true,
          expired: false,
          access_expires_at: iso(48),
        },
        NOW
      ).status
    ).toBe("ok");
  });

  it("uses the refresh expiry when present", () => {
    expect(
      assessStockbitHealth(
        {
          configured: true,
          logged_in: true,
          expired: false,
          access_expires_at: iso(10),
          refresh_expires_at: iso(72),
        },
        NOW
      ).status
    ).toBe("degraded");
    expect(
      assessStockbitHealth(
        {
          configured: true,
          logged_in: true,
          expired: false,
          refresh_expires_at: iso(24 * 30),
        },
        NOW
      ).status
    ).toBe("ok");
  });
});
