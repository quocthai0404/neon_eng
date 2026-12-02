export type Bindings = {
  DB: D1Database;
  CONTENT: R2Bucket;
  ASSETS: Fetcher;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: { accountId: string };
};
