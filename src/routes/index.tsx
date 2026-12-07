import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense, type ComponentType } from "react";

function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 3,
  delayMs = 350
) {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const mod = await factory();
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem("mastibase_chunk_reload");
        }
        return mod;
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
        }
      }
    }
    if (typeof window !== "undefined") {
      const alreadyReloaded = window.sessionStorage.getItem("mastibase_chunk_reload");
      if (!alreadyReloaded) {
        window.sessionStorage.setItem("mastibase_chunk_reload", "1");
        window.location.reload();
        return new Promise<{ default: T }>(() => {});
      }
    }
    throw lastError;
  });
}

const App = lazyWithRetry(() => import("@/legacy-app/App"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MastiBase - Cloud Media Storage & Delivery" },
      { name: "description", content: "MastiBase is a high-performance cloud media storage and management platform for videos and images with lightning-fast REST API delivery." },
      { property: "og:title", content: "MastiBase - Cloud Media Storage & Delivery" },
      { property: "og:description", content: "High-performance cloud media storage for videos and images with fast REST API delivery." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div id="root">
      <ClientOnly fallback={null}>
        <Suspense fallback={null}>
          <App />
        </Suspense>
      </ClientOnly>
    </div>
  );
}
