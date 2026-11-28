import { randomBytes, randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import { derive } from "../lib/finance-credentials.ts";
import { getPrisma } from "../lib/prisma.ts";

async function readPassword() {
  const input = process.stdin;
  if (!input.isTTY) {
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of input) {
      const block = Buffer.from(chunk);
      bytes += block.length;
      if (bytes > 1024) throw new Error("Invalid password input");
      chunks.push(block);
    }
    return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
  }
  process.stderr.write("Admin password (hidden): ");
  const raw = input.isRaw;
  input.setRawMode(true);
  input.resume();
  try {
    return await new Promise<string>((resolve, reject) => {
      let value = "";
      const onData = (chunk: Buffer) => {
        for (const char of chunk.toString("utf8")) {
          if (char === "\u0003" || char === "\r" || char === "\n") {
            input.off("data", onData);
            if (char === "\u0003") reject(new Error("Cancelled"));
            else resolve(value);
            return;
          }
          if (char === "\u007f" || char === "\b") value = [...value].slice(0, -1).join("");
          else if (char >= " " && value.length < 129) value += char;
        }
      };
      input.on("data", onData);
    });
  } finally {
    input.setRawMode(raw);
    input.pause();
    process.stderr.write("\n");
  }
}

async function main() {
  const username = (process.argv[2] ?? "").trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,40}$/.test(username)) {
    throw new Error("Expected a username of 3-40 letters, digits, dots, hyphens or underscores");
  }
  const password = await readPassword();
  if (password.length < 16 || password.length > 128 || password.toLowerCase().includes(username) || new Set(password).size < 8) {
    throw new Error("Use a unique passphrase of 16-128 characters, with varied characters and without your username");
  }
  nextEnv.loadEnvConfig(process.cwd());
  const db = getPrisma();
  try {
    const salt = randomBytes(16).toString("hex");
    const hash = (await derive(password, salt)).toString("hex");
    const outcome = await db.$transaction(async tx => {
      await tx.$queryRaw<{ locked: number }[]>`SELECT 1 AS locked FROM pg_advisory_xact_lock(551232935)`;
      if (await tx.user.count({ where: { role: "ADMIN" } })) return "Admin already exists";
      const result = await tx.user.createMany({
        data: { id: randomUUID(), username, salt, hash, role: "ADMIN", isAdmin: true, createdAt: new Date() },
        skipDuplicates: true,
      });
      return result.count ? "Admin created" : "Username is already in use";
    });
    console.log(outcome);
    if (outcome === "Username is already in use") process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main().catch(error => {
  const message = error instanceof Error ? error.message : "";
  console.error(/^(Expected a username|Use a unique passphrase|Cancelled$|Invalid password input$)/.test(message)
    ? message : "Admin setup failed. Check the database and migrations.");
  process.exitCode = 1;
});
