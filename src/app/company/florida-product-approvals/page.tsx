import { atlasMetadata, AtlasDirectoryPage } from "@/components/company/atlas/atlas-page";
import type { DirectoryParams } from "@/components/company/atlas/atlas-library";

export const metadata = atlasMetadata("en");

export default async function Page({ searchParams }: { searchParams: Promise<DirectoryParams> }) {
  return <AtlasDirectoryPage locale="en" params={await searchParams} />;
}
