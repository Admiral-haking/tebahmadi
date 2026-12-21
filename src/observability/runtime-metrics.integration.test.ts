import mongoose from "mongoose";
import { expect, it } from "vitest";
import { RuntimeCounters } from "./metrics-aggregate";
import { attachMongoMetrics } from "./runtime-metrics";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("records real driver timings once without storing query contents", async () => {
  const client = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27862/metrics_test?replicaSet=campaignDev", { monitorCommands: true });
  const counters = new RuntimeCounters();
  attachMongoMetrics(client, counters);
  attachMongoMetrics(client, counters);
  try {
    await client.connect();
    await client.db().collection("metrics_probe").findOne({ privateField: "private-value" });
    const result = counters.drain();
    expect(result.commands.find?.count).toBe(1);
    expect(result.pool.count).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain("private-value");
  } finally { await client.close(); }
});
