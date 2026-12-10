import type { AtlasCatalog } from "../src/components/company/atlas/atlas-model";

export function dataDirectory(frontend?: string): string;
export function digest(content: string | Uint8Array): string;
export function readAtlasSnapshot(directory?: string, verifyDisk?: boolean): {
  revision: string;
  syncedAt: string | null;
  catalog: AtlasCatalog;
};
