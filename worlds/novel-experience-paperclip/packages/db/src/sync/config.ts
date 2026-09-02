export interface SyncConfig {
  prodProject: string;
  prodInstance: string;
  prodDb: string;
  bucket: string;
  localContainer: string;
  localDb: string;
  localUser: string;
  containerCmd: string;
}

/** Resolve data-sync targets. Defaults encode the single-project prod topology. */
export function resolveSyncConfig(env: Record<string, string | undefined> = process.env): SyncConfig {
  return {
    prodProject: env.NOVEL_PROD_PROJECT ?? "novel-experience-c405f",
    prodInstance: env.NOVEL_PROD_INSTANCE ?? "novel-pg",
    prodDb: env.NOVEL_PROD_DB ?? "novel",
    bucket: env.NOVEL_SYNC_BUCKET ?? "novel-experience-c405f-sql-sync",
    localContainer: env.NOVEL_LOCAL_CONTAINER ?? "novel-db",
    localDb: env.NOVEL_LOCAL_DB ?? "novel",
    localUser: env.NOVEL_LOCAL_USER ?? "novel",
    containerCmd: env.NOVEL_CONTAINER_CMD ?? "podman",
  };
}
