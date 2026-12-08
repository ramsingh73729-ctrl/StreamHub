declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    STREAMHUB_API_ORIGIN?: string;
  }
}
