import { atlasMetadata, AtlasDirectoryPage, type AtlasQueryParams } from "@/components/company/atlas/atlas-page";

type Props = { searchParams: Promise<AtlasQueryParams> };

export async function generateMetadata({ searchParams }: Props) {
  return atlasMetadata("en", await searchParams);
}

export default async function Page({ searchParams }: Props) {
  return <AtlasDirectoryPage locale="en" params={await searchParams} />;
}
