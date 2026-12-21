import { PageLoading, SkTable, SkTiles } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// A Legal page: title, figures, then its one shared table, in the Business Flow colours.
export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle}>
      <SkTiles n={4} />
      <SkTable cols={8} />
    </PageLoading>
  );
}
