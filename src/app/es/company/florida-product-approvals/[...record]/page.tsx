import { atlasMetadata, AtlasSeriesPage, resolveSeries } from "@/components/company/atlas/atlas-page";

type Props = { params: Promise<{ record: string[] }> };

export async function generateMetadata({ params }: Props) {
  return atlasMetadata("es", resolveSeries((await params).record).group);
}

export default async function Page({ params }: Props) {
  return <AtlasSeriesPage locale="es" detail={resolveSeries((await params).record)} />;
}
