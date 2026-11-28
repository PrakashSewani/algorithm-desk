import type { CollectionExport } from "./api";

export function isCollectionExport(value: unknown): value is CollectionExport {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CollectionExport>;
  return candidate.format === "algorithm-desk/collection" && typeof candidate.name === "string" && Array.isArray(candidate.problems);
}

/** Reads and shape-checks a collection export file. Throws a user-facing Error. */
export async function parseCollectionFile(file: File): Promise<CollectionExport> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error(`${file.name} is not valid JSON.`);
  }
  if (!isCollectionExport(parsed)) throw new Error(`${file.name} is not an Algorithm Desk collection export.`);
  return parsed;
}

/**
 * Opens the browser file picker and resolves with the parsed export, or null if the
 * user cancelled. Use this from places without their own file input (e.g. the command palette).
 */
export function pickCollectionFile(): Promise<CollectionExport | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.style.display = "none";
    let settled = false;
    const cleanup = () => input.remove();
    input.addEventListener("change", () => {
      settled = true;
      const file = input.files?.[0];
      cleanup();
      if (!file) return resolve(null);
      parseCollectionFile(file).then(resolve, reject);
    });
    input.addEventListener("cancel", () => {
      if (!settled) resolve(null);
      cleanup();
    });
    document.body.appendChild(input);
    input.click();
  });
}

/** Triggers a download of a collection export as `<name>.algorithm-desk.json`. */
export function downloadCollection(data: CollectionExport): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${data.name}.algorithm-desk.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
