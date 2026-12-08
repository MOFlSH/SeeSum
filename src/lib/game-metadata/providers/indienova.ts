import type {
  GameMetadataProvider,
  GameSearchParams
} from "../types";
import {
  parseIndienovaGameDetails,
  parseIndienovaSuggestions
} from "./indienova-parser";

const BASE_URL = "https://indienova.com";
const TIMEOUT_MS = 6000;
const SAFE_SLUG = /^[a-z0-9][a-z0-9-]*$/i;

const COMMON_HEADERS = {
  Referer: `${BASE_URL}/gamedb`,
  "User-Agent": "SeeSum/0.1 game-metadata (+local personal asset manager)"
};

type HttpError = Error & { status: number };

function httpError(status: number): HttpError {
  const error = new Error(`indienova request failed with status ${status}`) as HttpError;
  error.status = status;
  return error;
}

function timeoutSignal(callerSignal?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const abortFromCaller = () => controller.abort(callerSignal?.reason);

  if (callerSignal) {
    if (callerSignal.aborted) {
      abortFromCaller();
    } else {
      callerSignal.addEventListener("abort", abortFromCaller, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup() {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", abortFromCaller);
    }
  };
}

export function createIndienovaProvider(
  fetchImpl: typeof fetch = fetch
): GameMetadataProvider {
  return {
    source: "indienova",

    async enabled() {
      return true;
    },

    async search(params: GameSearchParams) {
      const query = params.query?.trim();
      if (!query || query.length < 2) return [];

      const limit = Math.min(Math.max(params.limit ?? 10, 0), 15);
      const url = new URL("/get/gameDBName", BASE_URL);
      url.searchParams.set("query", query);
      const request = timeoutSignal(params.signal);

      try {
        const response = await fetchImpl(url, {
          method: "GET",
          headers: {
            ...COMMON_HEADERS,
            Accept: "application/json",
            "X-Requested-With": "XMLHttpRequest"
          },
          signal: request.signal
        });
        if (!response.ok) throw httpError(response.status);

        return parseIndienovaSuggestions(await response.json()).slice(0, limit);
      } finally {
        request.cleanup();
      }
    },

    async getDetails(externalId: string) {
      const slug = externalId.trim();
      if (!SAFE_SLUG.test(slug)) return null;

      const request = timeoutSignal();
      try {
        const response = await fetchImpl(
          `${BASE_URL}/game/${encodeURIComponent(slug)}`,
          {
            method: "GET",
            headers: {
              ...COMMON_HEADERS,
              Accept: "text/html,application/xhtml+xml",
              "X-Requested-With": "XMLHttpRequest"
            },
            signal: request.signal
          }
        );
        if (response.status === 404) return null;
        if (!response.ok) throw httpError(response.status);

        return parseIndienovaGameDetails(await response.text(), slug);
      } finally {
        request.cleanup();
      }
    }
  };
}

export const indienovaProvider = createIndienovaProvider();
