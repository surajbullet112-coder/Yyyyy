import { createFileRoute } from "@tanstack/react-router";
import { createServerOnlyFn } from "@tanstack/react-start";

const runLegacyRequest = createServerOnlyFn(async (request: Request) => {
  const { handleLegacy } = await import("@/server/legacy/handler");
  return handleLegacy(request);
});

const run = ({ request }: { request: Request }) => runLegacyRequest(request);

export const Route = createFileRoute("/uploads/$")({
  server: { handlers: { GET: run, HEAD: run, OPTIONS: run } },
});
