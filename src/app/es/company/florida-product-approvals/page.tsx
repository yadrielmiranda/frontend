import { atlasMetadata, AtlasDirectoryPage, type AtlasQueryParams } from "@/components/company/atlas/atlas-page";

type Props = { searchParams: Promise<AtlasQueryParams> };

export async function generateMetadata({ searchParams }: Props) {
  return atlasMetadata("es", await searchParams);
}

export default async function Page({ searchParams }: Props) {
  return <AtlasDirectoryPage locale="es" params={await searchParams} />;
}
