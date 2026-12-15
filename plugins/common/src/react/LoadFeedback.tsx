import { Button } from "./Button";
import { InlineNotice } from "./InlineNotice";

interface LoadFeedbackProps {
  loading: boolean;
  initialLabel: string;
  hasData: boolean;
  error?: string;
  retry?: () => void;
  retryLabel?: string;
  className?: string;
}

/** Only first load replaces an empty area. Keep prior content mounted during refresh. */
export function LoadFeedback({
  loading, initialLabel, hasData, error, retry, retryLabel = "重试", className,
}: LoadFeedbackProps) {
  if (error) {
    return <InlineNotice tone={hasData ? "warning" : "error"} className={className}
      action={retry && <Button size="xs" disabled={loading} onClick={retry}>{retryLabel}</Button>}>
      {error}{hasData && "（仍显示上次成功读取的结果）"}
    </InlineNotice>;
  }
  return loading && !hasData
    ? <InlineNotice tone="progress" appearance="plain" className={className}>{initialLabel}</InlineNotice>
    : null;
}
