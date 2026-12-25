import { stdin } from "node:process";
import dataSource from "../database/data-source.js";
import {
  hashPassword,
  isValidPassword,
  normalizeUsername,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "./credentials.js";
import { USER_ROLE, User } from "./user.entity.js";

const BOOTSTRAP_LOCK_NAMESPACE = 3410;
const BOOTSTRAP_ADMIN_LOCK = 1;
const PASSWORD_LENGTH_ERROR = `The password must be ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} characters.`;

async function readPassword(): Promise<string> {
  stdin.setEncoding("utf8");
  let input = "";
  for await (const chunk of stdin) {
    input += String(chunk);
    if (input.length > PASSWORD_MAX_LENGTH + 2) throw new Error(PASSWORD_LENGTH_ERROR);
  }
  return input.replace(/\r?\n$/, "");
}

async function bootstrap(): Promise<void> {
  const username = normalizeUsername(process.argv[2]);
  if (!username || stdin.isTTY) {
    throw new Error("Pass an administrator username and pipe the initial password through stdin.");
  }
  const password = await readPassword();
  if (!isValidPassword(password)) throw new Error(PASSWORD_LENGTH_ERROR);
  const passwordHash = await hashPassword(password);

  await dataSource.initialize();
  try {
    await dataSource.transaction(async (manager) => {
      // Serialize initialization across terminals and application instances.
      await manager.query("SELECT pg_advisory_xact_lock($1, $2)", [
        BOOTSTRAP_LOCK_NAMESPACE,
        BOOTSTRAP_ADMIN_LOCK,
      ]);
      const users = manager.getRepository(User);
      if (await users.exists()) {
        throw new Error("ShipDeck already has accounts. Sign in as an administrator to add more.");
      }
      await users.save(users.create({ username, passwordHash, role: USER_ROLE.ADMIN }));
    });
    console.info(`Created the first ShipDeck administrator: ${username}`);
  } finally {
    await dataSource.destroy();
  }
}

void bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not create the initial administrator.");
  process.exitCode = 1;
});
