import { loadConfig } from "./config.js";
import { createServicePool } from "./db/pools.js";
import { initEmailHashKey } from "./httpx/emailHash.js";
import { FakeSender, ResendSender } from "./notifications/resend.js";
import { runWorker } from "./notifications/worker.js";
import { logFatal } from "./logFatal.js";

async function main(): Promise<void> {
  const cfg = loadConfig();
  initEmailHashKey(cfg.EMAIL_HASH_KEY);
  const pool = createServicePool(cfg.DATABASE_URL_SERVICE_ROLE, cfg.POOL_MAX_CONNS);

  const sender = cfg.RESEND_API_KEY
    ? new ResendSender(cfg.RESEND_API_KEY, cfg.RESEND_FROM_ADDRESS)
    : new FakeSender();

  if (!cfg.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY missing; using fake email sender");
  }

  const ac = new AbortController();
  const onSignal = () => ac.abort();
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  console.log("notification worker started");
  try {
    await runWorker({ cfg, pool, sender }, ac.signal);
  } finally {
    await pool.pool.end();
  }
}

main().catch((err) => {
  logFatal(err);
  process.exit(1);
});
