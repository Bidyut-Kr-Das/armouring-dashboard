import { PageLoading, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// A tender desk page: title and summary, then its shared tables, in the Business Flow colours.
export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle}>
      <SkTable cols={8} />
    </PageLoading>
  );
}
