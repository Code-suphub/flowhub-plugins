import type { ReactNode } from "react";
import { cx } from "./cx";
import "./inline-notice.css";

export type NoticeTone = "info" | "success" | "warning" | "error" | "progress";

export interface InlineNoticeProps {
  tone?: NoticeTone;
  role?: "alert" | "status" | "none";
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  appearance?: "tinted" | "plain";
}

const paths = {
  info: "M12 11v5m0-9v.2",
  success: "m7 12 3 3 7-7",
  warning: "M12 7v6m0 3v.2",
  error: "m9 9 6 6m0-6-6 6",
  progress: "M12 7v5l3 2",
};

/** Only the message is announced. Retry and dismiss controls stay outside the live region. */
export function InlineNotice({
  tone = "info", role = tone === "error" ? "alert" : "status",
  action, children, className, appearance = "tinted",
}: InlineNoticeProps) {
  return (
    <div className={cx("fh-notice", className)} data-tone={tone} data-appearance={appearance}>
      <svg className="fh-notice__icon" width="16" height="16" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d={paths[tone]} />
      </svg>
      <div className="fh-notice__message" role={role === "none" ? undefined : role}>{children}</div>
      {action}
    </div>
  );
}
