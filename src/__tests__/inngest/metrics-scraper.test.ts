import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  notifySSE: vi.fn(),
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("@/inngest/client", () => ({
  inngest: { createFunction: (_config: unknown, handler: unknown) => handler },
}));
vi.mock("@/db/connection", () => ({
  db: {
    query: { projects: { findMany: m.findMany, findFirst: m.findFirst } },
    insert: () => ({ values: async () => undefined }),
  },
}));
vi.mock("@/lib/sse/notify", () => ({ notifySSE: m.notifySSE }));
vi.mock("@/lib/logger", () => ({ createModuleLogger: () => m.log }));

import { metricsScraper } from "@/inngest/functions/metrics-scraper";

const run = () =>
  (metricsScraper as unknown as (ctx: unknown) => Promise<unknown>)({
    step: { run: (_id: string, fn: () => unknown) => fn() },
  });

/** What production has: no local path, no Dokploy app. */
const unconfigured = {
  id: "a",
  slug: "a",
  localPath: null,
  dokployAppId: null,
};
/** A local project whose metrics port is inferred from its stack. */
const configured = {
  id: "b",
  slug: "b",
  localPath: "/nonexistent",
  techStack: ["next.js"],
};

describe("metricsScraper", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    m.findMany.mockResolvedValue([
      { id: "a", name: "a" },
      { id: "b", name: "b" },
    ]);
  });

  it("counts unconfigured projects as skipped, not errors", async () => {
    m.findFirst.mockResolvedValue(unconfigured);

    expect(await run()).toEqual({ projectsScraped: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(m.log.info).toHaveBeenCalledWith(
      { projectsScraped: 0, skipped: 2, errors: 0 },
      "Metrics scrape complete"
    );
    expect(m.log.warn).not.toHaveBeenCalled();
    expect(m.log.error).not.toHaveBeenCalled();
  });

  it.each([
    ["HTTP 500", () => Promise.resolve(new Response("", { status: 500 }))],
    ["network failure", () => Promise.reject(new Error("connection refused"))],
  ])("warns on a real error (%s)", async (_name, response) => {
    m.findFirst
      .mockResolvedValueOnce(unconfigured)
      .mockResolvedValueOnce(configured);
    fetchMock.mockImplementation(response);

    expect(await run()).toEqual({ projectsScraped: 1 });
    expect(m.log.warn).toHaveBeenCalledWith(
      { projectsScraped: 1, skipped: 1, errors: 1 },
      "Metrics scrape complete"
    );
  });

  it("warns when the database lookup fails", async () => {
    m.findFirst.mockRejectedValue(new Error("db down"));

    await run();
    expect(m.log.warn).toHaveBeenCalledWith(
      { projectsScraped: 2, skipped: 0, errors: 2 },
      "Metrics scrape complete"
    );
  });

  it("logs a successful scrape at info", async () => {
    m.findFirst
      .mockResolvedValueOnce(unconfigured)
      .mockResolvedValueOnce(configured);
    fetchMock.mockResolvedValue(new Response("up 1\n"));

    expect(await run()).toEqual({ projectsScraped: 1 });
    expect(m.log.warn).not.toHaveBeenCalled();
    expect(m.notifySSE).toHaveBeenCalledWith(
      "metrics.scraped",
      expect.objectContaining({ projectsScraped: 1 })
    );
  });
});
