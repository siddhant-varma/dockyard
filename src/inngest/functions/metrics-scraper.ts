/**
 * Prometheus metrics scraper worker.
 *
 * Cron: every 60 seconds. Scrapes /metrics endpoints from DIP Level 2+ projects.
 */

import { inngest } from "../client";
import { eq } from "drizzle-orm";
import { db } from "@/db/connection";
import { projects } from "@/db/schema";
import { notifySSE } from "@/lib/sse/notify";
import { createModuleLogger } from "@/lib/logger";

const log = createModuleLogger("inngest.metrics-scraper");

export const metricsScraper = inngest.createFunction(
  {
    id: "metrics-scraper",
    name: "Prometheus Metrics Scraper",
    triggers: [{ cron: "* * * * *" }],
  },
  async ({ step }) => {
    log.info("Metrics scrape started");

    const dipProjects = await step.run("load-dip-projects", async () => {
      return db.query.projects.findMany({
        where: eq(projects.status, "active"),
        columns: { id: true, name: true },
      });
    });

    if (dipProjects.length === 0) {
      log.info("No DIP projects found — skipping metrics scrape");
      return { projectsScraped: 0 };
    }

    const results = await step.run("scrape-metrics", async () => {
      const { scrapeMetrics } = await import("@/lib/metrics/scraper");
      const scraped = [];
      for (const project of dipProjects.slice(0, 5)) {
        try {
          const result = await scrapeMetrics(project.id);
          scraped.push({ ...result, projectId: project.id });
        } catch (scrapeErr) {
          log.error(
            { err: scrapeErr, projectId: project.id },
            "Individual metrics scrape failed"
          );
          scraped.push({
            projectId: project.id,
            error: true,
            metricsStored: 0,
          });
        }
      }
      return scraped;
    });

    const skipped = results.filter((r) => "skipped" in r && r.skipped).length;
    const errors = results.filter((r) => "error" in r && r.error).length;
    const projectsScraped = results.length - skipped;
    log[errors > 0 ? "warn" : "info"](
      { projectsScraped, skipped, errors },
      "Metrics scrape complete"
    );

    await notifySSE("metrics.scraped", {
      projectsScraped,
      timestamp: new Date().toISOString(),
    });

    return { projectsScraped };
  }
);
