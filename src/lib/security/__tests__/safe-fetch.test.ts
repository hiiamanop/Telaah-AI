import { describe, expect, it } from "vitest";
import { assertPublicUrl, isPrivateIp } from "../safe-fetch";

describe("safe fetch address guard", () => {
  it("blocks private IPv4 ranges", () => {
    for (const address of [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
    ]) {
      expect(isPrivateIp(address)).toBe(true);
    }
  });

  it("blocks private IPv6 ranges", () => {
    for (const address of ["::1", "::", "fc00::1", "fd12::1", "fe80::1", "ff02::1"]) {
      expect(isPrivateIp(address)).toBe(true);
    }
  });

  it("allows public IP literals", () => {
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    expect(isPrivateIp("1.1.1.1")).toBe(false);
  });

  it("rejects loopback and metadata hostnames without DNS lookup", async () => {
    await expect(assertPublicUrl("http://127.0.0.1:8001/health")).rejects.toThrow();
    await expect(assertPublicUrl("http://localhost/health")).rejects.toThrow();
    await expect(
      assertPublicUrl("http://169.254.169.254/latest/meta-data/")
    ).rejects.toThrow();
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow();
    await expect(assertPublicUrl("http://user:pass@example.com/")).rejects.toThrow();
  });
});
