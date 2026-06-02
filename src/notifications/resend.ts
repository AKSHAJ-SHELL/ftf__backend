import { randomUUID } from "node:crypto";
import { Resend } from "resend";

export type SendParams = {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
};

export interface EmailSender {
  send(params: SendParams): Promise<{ messageId: string | null }>;
}

export class ResendSender implements EmailSender {
  private readonly client: Resend;
  private readonly from: string;

  constructor(apiKey: string, from: string) {
    this.client = new Resend(apiKey);
    this.from = from;
  }

  async send(params: SendParams): Promise<{ messageId: string | null }> {
    const result = await this.client.emails.send(
      {
        from: this.from,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
      },
      { idempotencyKey: params.idempotencyKey },
    );
    if (result.error) {
      throw new Error(result.error.message);
    }
    return { messageId: result.data?.id ?? null };
  }
}

export class FakeSender implements EmailSender {
  async send(_params: SendParams): Promise<{ messageId: string | null }> {
    return { messageId: `fake-${randomUUID()}` };
  }
}
