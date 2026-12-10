import { atlasMetadata, AtlasSeriesPage, resolveSeries, type AtlasQueryParams } from "@/components/company/atlas/atlas-page";

type Props = { params: Promise<{ record: string[] }>; searchParams: Promise<AtlasQueryParams> };

export async function generateMetadata({ params, searchParams }: Props) {
  const { group } = resolveSeries((await params).record);
  return atlasMetadata("en", await searchParams, group);
}

export default async function Page({ params }: Props) {
  return <AtlasSeriesPage locale="en" detail={resolveSeries((await params).record)} />;
}
