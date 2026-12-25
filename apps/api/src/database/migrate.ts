import dataSource from "./data-source.js";

async function migrate(): Promise<void> {
  await dataSource.initialize();
  try {
    const migrations = await dataSource.runMigrations();
    console.info(`Applied ${migrations.length} database migration(s).`);
  } finally {
    await dataSource.destroy();
  }
}

void migrate().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
