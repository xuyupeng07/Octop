/**
 * Vitest jsdom setup.
 *
 * Antd's components rely on a few browser APIs jsdom doesn't ship:
 *   - ``window.matchMedia`` (used by Grid responsive breakpoints)
 *   - ``ResizeObserver`` (used by Card/Drawer/Modal portals)
 *   - ``IntersectionObserver`` (used by virtual lists)
 *
 * Recharts also wants ``ResizeObserver`` for the ``ResponsiveContainer``;
 * it'll log a console error otherwise even though our snapshot tests
 * don't actually render the chart at a real size.
 */

import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// Auto-mock react-i18next so components' ``t(key, fallback)`` calls
// resolve synchronously to ``fallback`` without needing the real
// i18n module (which would async-fetch tool labels and add 1-2s of
// console noise per test file).
vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();

  type TOptions = Record<string, unknown> & { defaultValue?: string };

  // Interpolate ``{{name}}`` placeholders like real i18next so tests can
  // assert user-visible copy such as "已捕获 42 条对话记忆".
  const interpolate = (template: string, options?: TOptions): string => {
    if (!options) return template;
    return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
      name in options ? String(options[name]) : match,
    );
  };

  return {
    ...actual,
    useTranslation: () => ({
      t: (
        key: string,
        fallback?: string | TOptions,
        options?: TOptions,
      ): string => {
        if (typeof fallback === "string") return interpolate(fallback, options);
        if (fallback && typeof fallback === "object") {
          const template = fallback.defaultValue ?? key;
          return interpolate(template, fallback);
        }
        return key;
      },
      i18n: {
        language: "zh",
        changeLanguage: () => Promise.resolve(),
        exists: () => false,
      },
    }),
    Trans: ({ children }: { children?: React.ReactNode }) => children,
  };
});

afterEach(() => {
  cleanup();
  // A working Storage polyfill must not leak UI state (sidebar width, view
  // mode, hidden groups, query cache) from one test into the next.
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

if (typeof globalThis.DOMMatrix === "undefined") {
  // pdf.js touches DOMMatrix at import time; jsdom does not implement it.
  globalThis.DOMMatrix = class DOMMatrix {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;
  } as unknown as typeof DOMMatrix;
}

if (typeof window !== "undefined") {
  // Some jsdom builds run without a storage origin, so window.localStorage is
  // undefined. The dashboard persists theme/nav/query state there; tests need a
  // real Storage implementation. Implement it on ``Storage.prototype`` so
  // existing tests that spy on ``Storage.prototype.setItem`` still intercept.
  const storageData = new WeakMap<object, Map<string, string>>();

  const storageProto = Storage.prototype as Storage & {
    __octopStoragePatched?: boolean;
  };
  if (!storageProto.__octopStoragePatched) {
    Object.defineProperty(storageProto, "__octopStoragePatched", {
      value: true,
      configurable: true,
    });
    Object.defineProperty(storageProto, "length", {
      configurable: true,
      get(this: Storage) {
        return storageData.get(this)?.size ?? 0;
      },
    });
    Object.defineProperty(storageProto, "getItem", {
      configurable: true,
      writable: true,
      value(this: Storage, key: string) {
        return storageData.get(this)?.get(String(key)) ?? null;
      },
    });
    Object.defineProperty(storageProto, "setItem", {
      configurable: true,
      writable: true,
      value(this: Storage, key: string, value: string) {
        const data = storageData.get(this);
        if (!data) throw new Error("Illegal invocation");
        data.set(String(key), String(value));
      },
    });
    Object.defineProperty(storageProto, "removeItem", {
      configurable: true,
      writable: true,
      value(this: Storage, key: string) {
        storageData.get(this)?.delete(String(key));
      },
    });
    Object.defineProperty(storageProto, "clear", {
      configurable: true,
      writable: true,
      value(this: Storage) {
        storageData.get(this)?.clear();
      },
    });
    Object.defineProperty(storageProto, "key", {
      configurable: true,
      writable: true,
      value(this: Storage, index: number) {
        return [...(storageData.get(this)?.keys() ?? [])][index] ?? null;
      },
    });
  }

  const createStorage = (): Storage => {
    const storage = Object.create(Storage.prototype) as Storage;
    storageData.set(storage, new Map());
    return storage;
  };

  const installStorage = (name: "localStorage" | "sessionStorage") => {
    // Replace jsdom's internal Storage instance too: it is created from a
    // different prototype, so tests that spy on ``Storage.prototype.setItem``
    // would otherwise miss it.
    const storage = createStorage();
    Object.defineProperty(window, name, {
      configurable: true,
      value: storage,
    });
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: storage,
    });
  };
  installStorage("localStorage");
  installStorage("sessionStorage");

  // matchMedia
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }

  // ResizeObserver
  class _ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  if (!window.ResizeObserver) {
    (
      window as unknown as { ResizeObserver: typeof _ResizeObserver }
    ).ResizeObserver = _ResizeObserver;
  }

  // IntersectionObserver
  class _IntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
    root = null;
    rootMargin = "";
    thresholds = [];
  }
  if (!window.IntersectionObserver) {
    (
      window as unknown as {
        IntersectionObserver: typeof _IntersectionObserver;
      }
    ).IntersectionObserver = _IntersectionObserver;
  }

  // jsdom doesn't implement ``getComputedStyle().transition`` properly,
  // so antd's wave / motion can throw — silence that one noisy console
  // warning without hiding real errors.
  const _origError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const first = args[0];
    if (
      typeof first === "string" &&
      (first.includes(
        "Not implemented: HTMLFormElement.prototype.requestSubmit",
      ) ||
        first.includes("React does not recognize the") ||
        first.includes("antd: ") ||
        first.includes("[antd:"))
    ) {
      return;
    }
    _origError(...args);
  };
}
