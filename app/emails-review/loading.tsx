import { PageLoading, SkTiles } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle}>
      <SkTiles n={4} />
    </PageLoading>
  );
}
