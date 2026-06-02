import type { ServicePool } from "../db/pools.js";
import { enqueueNotification } from "../db/queries.js";

export class NotificationQueue {
  constructor(private readonly servicePool: ServicePool) {}

  async enqueue(kind: string, toEmail: string, payload: object): Promise<string> {
    return this.servicePool.withTx((client) =>
      enqueueNotification(client, kind, toEmail, payload),
    );
  }
}
