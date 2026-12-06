export type StockbitHealthStatus =
  | "ok"
  | "degraded"
  | "down"
  | "not_configured";

export interface StockbitStatusLike {
  configured?: boolean;
  logged_in?: boolean;
  expired?: boolean;
  access_expires_at?: string | null;
  refresh_expires_at?: string | null;
}

export interface StockbitHealth {
  status: StockbitHealthStatus;
  detail: string;
}

const HOUR = 3600_000;

function hoursUntil(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const time = Date.parse(iso);
  return Number.isFinite(time) ? (time - now) / HOUR : null;
}

function formatHours(hours: number): string {
  if (hours >= 48) return `${Math.floor(hours / 24)} hari`;
  return `${Math.max(0, Math.floor(hours))} jam`;
}

/**
 * Reflect the scraper's real Stockbit session instead of assuming the refresh
 * token is a decodable JWT. Access-only sessions stay usable until they expire.
 */
export function assessStockbitHealth(
  status: StockbitStatusLike | null,
  now = Date.now()
): StockbitHealth {
  if (!status) {
    return { status: "down", detail: "status Stockbit tidak tersedia" };
  }
  if (!status.configured) {
    return { status: "not_configured", detail: "sesi Stockbit belum ada" };
  }
  if (status.expired || status.logged_in === false) {
    return { status: "down", detail: "sesi Stockbit expired" };
  }

  const accessHours = hoursUntil(status.access_expires_at, now);
  if (accessHours !== null && accessHours <= 0) {
    return { status: "down", detail: "access token Stockbit expired" };
  }

  const refreshHours = hoursUntil(status.refresh_expires_at, now);
  if (refreshHours !== null) {
    if (refreshHours <= 0) {
      return { status: "down", detail: "refresh token Stockbit expired" };
    }
    if (refreshHours <= 7 * 24) {
      return {
        status: "degraded",
        detail: `refresh token tersisa ${formatHours(refreshHours)}`,
      };
    }
    return { status: "ok", detail: "sesi Stockbit aktif" };
  }

  if (accessHours !== null) {
    if (accessHours <= 24) {
      return {
        status: "degraded",
        detail: `access token tersisa ${formatHours(accessHours)}; refresh token tidak tersedia`,
      };
    }
    return {
      status: "ok",
      detail: `access token tersisa ${formatHours(accessHours)}; refresh token tidak tersedia`,
    };
  }

  return { status: "degraded", detail: "token Stockbit tidak terbaca" };
}
