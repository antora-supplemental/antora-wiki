// Scheduled hourly check running daily/weekly GitHub backup per wiki_settings
import type { Config } from "@netlify/functions";
import { createClient } from "@libsql/client";
import { createLibSqlAdapter } from "../../src/db/adapter.js";
import { WikiRepository } from "../../src/db/repository.js";
import { isScheduledBackupDue, runGitHubBackup } from "../../src/services/git-backup.js";

export default async () => {
  const url = Netlify.env.get("TURSO_DATABASE_URL");
  if (!url) return;
  const repo = new WikiRepository(createLibSqlAdapter(createClient({ url, authToken: Netlify.env.get("TURSO_AUTH_TOKEN") })));
  const settings = await repo.getSettings();
  if (isScheduledBackupDue(settings.backup_schedule, settings.last_backup_at)) {
    await runGitHubBackup(
      repo,
      {
        GITHUB_BACKUP_TOKEN: Netlify.env.get("GITHUB_BACKUP_TOKEN"),
        GITHUB_BACKUP_REPO: Netlify.env.get("GITHUB_BACKUP_REPO"),
        GITHUB_BACKUP_BRANCH: Netlify.env.get("GITHUB_BACKUP_BRANCH"),
      },
      "scheduled"
    );
  }
};

export const config: Config = {
  schedule: "0 * * * *", // hourly UTC check; honors Daily / Weekly / Off in Special:Settings
};
