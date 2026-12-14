import { PageLoading, SkTable, SkTiles } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// A Distribution Projects page: title, tiles, then its shared tables, in the Business Flow colours.
export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle}>
      <SkTiles n={6} />
      <SkTable cols={8} />
    </PageLoading>
  );
}
