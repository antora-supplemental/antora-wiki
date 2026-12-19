import { createWikiApp } from "./app.js";
import { createD1Adapter } from "./db/adapter.js";
import { WikiRepository } from "./db/repository.js";
import type { WikiEnv } from "./env.js";
import { isScheduledBackupDue, runGitHubBackup } from "./services/git-backup.js";

const app = createWikiApp((env) => {
  if (!env.DB) throw new Error("Cloudflare D1 binding `DB` is missing");
  return createD1Adapter(env.DB);
});

export default {
  async fetch(request: Request, env: WikiEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/assets/") && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return app.fetch(request, env, ctx);
  },

  async scheduled(_controller: ScheduledController, env: WikiEnv, ctx: ExecutionContext): Promise<void> {
    if (!env.DB) return;
    ctx.waitUntil(
      (async () => {
        const repo = new WikiRepository(createD1Adapter(env.DB!));
        const settings = await repo.getSettings();
        if (isScheduledBackupDue(settings.backup_schedule, settings.last_backup_at)) {
          await runGitHubBackup(repo, env, "scheduled");
        }
      })()
    );
  },
} satisfies ExportedHandler<WikiEnv>;
