import { createFileRoute } from "@tanstack/react-router";
import { createServerOnlyFn } from "@tanstack/react-start";

const runLegacyRequest = createServerOnlyFn(async (request: Request) => {
  const { handleLegacy } = await import("@/server/legacy/handler");
  return handleLegacy(request);
});

const run = ({ request }: { request: Request }) => runLegacyRequest(request);

export const Route = createFileRoute("/api/$")({
  server: {
    handlers: { GET: run, POST: run, PUT: run, PATCH: run, DELETE: run, OPTIONS: run, HEAD: run },
  },
});
