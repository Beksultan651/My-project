export function csvDocument(rows: readonly (readonly (string | number | bigint)[])[]) {
  return "\ufeff" + rows.map((row) => row.map((cell) => {
    if (typeof cell === "number") return String(cell);
    if (typeof cell === "bigint") {
      // BigInt cells represent exact minor units from the database.
      const amount = cell < BigInt(0) ? -cell : cell;
      return (cell < BigInt(0) ? "-" : "") + String(amount / BigInt(100)) +
        "." + String(amount % BigInt(100)).padStart(2, "0");
    }
    const normalized = cell.trimStart();
    const risky = /^[=+\-@\t\r\n]/.test(cell) || /^[=+\-@]/.test(normalized) ||
      /[\t\r\n]/.test(cell.slice(0, cell.length - normalized.length));
    return '"' + (risky ? "'" : "") + cell.replaceAll('"', '""') + '"';
  }).join(";")).join("\r\n");
}
