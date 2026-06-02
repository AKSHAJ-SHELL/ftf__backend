export const KIND_CONFIRM_EMAIL = "confirm_email";

export type ConfirmEmailPayload = {
  confirm_url: string;
  unsubscribe_url: string;
};
