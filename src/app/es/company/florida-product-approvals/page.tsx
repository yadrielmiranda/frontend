import { atlasMetadata, AtlasDirectoryPage } from "@/components/company/atlas/atlas-page";
import type { DirectoryParams } from "@/components/company/atlas/atlas-library";

export const metadata = atlasMetadata("es");

export default async function Page({ searchParams }: { searchParams: Promise<DirectoryParams> }) {
  return <AtlasDirectoryPage locale="es" params={await searchParams} />;
}
