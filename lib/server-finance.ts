import { open } from "node:fs/promises";
import path from "node:path";
import { decodeFinance } from "./finance-storage.ts";

export const serverFinancePath = path.resolve(/*turbopackIgnore: true*/ process.env.QARJY_LEGACY_PATH || "data/finance.json");

export const legacyFileLimit = 6 * 1024 * 1024;

export async function readServerFinance(filename = serverFinancePath) {
  try {
    const handle = await open(/*turbopackIgnore: true*/ filename, "r");
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > legacyFileLimit) return null;
      const buffer = Buffer.alloc(info.size + 1);
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      if (length !== info.size) return null;
      return decodeFinance(buffer.toString("utf8", 0, length), new Date().toISOString());
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}
