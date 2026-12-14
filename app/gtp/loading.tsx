import { PageLoading, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle}>
      <SkTable cols={8} />
    </PageLoading>
  );
}
