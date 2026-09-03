import express from "express";
import { ingestRouter } from "./routes/ingest";
import { searchRouter } from "./routes/search";
import { statsRouter } from "./routes/stats";

export function createApp() {
  const app = express();

  app.use(express.static("public"));
  // Bulk payload can be a few MB.
  app.use(express.json({ limit: "5mb" }));

  app.get("/health", (_req, res) => res.json({ ok: true }));

  // /mentions/stats is registered before /mentions; paths are distinct anyway.
  app.use(ingestRouter);
  app.use(statsRouter);
  app.use(searchRouter);

  return app;
}
