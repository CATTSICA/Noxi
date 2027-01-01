declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    NOXI_REMINDER_TOKEN?: string;
  }
}
