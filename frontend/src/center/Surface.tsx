import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router";

export function Panel({
  icon: Icon,
  title,
  to,
  children,
}: {
  icon: LucideIcon;
  title: string;
  to?: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h2>
        <Icon aria-hidden />
        {title}
        {to && (
          <Link to={to} aria-label={"Open " + title}>
            <ArrowUpRight />
          </Link>
        )}
      </h2>
      {children}
    </section>
  );
}
export function Indicator({
  tone = "normal",
  children,
}: {
  tone?: "good" | "warning" | "error" | "normal";
  children: ReactNode;
}) {
  return (
    <span className="indicator" data-tone={tone}>
      {children}
    </span>
  );
}
export function Notice({
  kind,
  children,
}: {
  kind: "loading" | "empty" | "error";
  children: ReactNode;
}) {
  return (
    <div
      className="vx-notice"
      data-kind={kind}
      role={kind === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
export function Meter({
  label,
  icon: Icon,
  value,
}: {
  label: string;
  icon: LucideIcon;
  value?: number | null;
}) {
  const percent = label !== "Network";
  const valid =
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    (!percent || value <= 100);
  return (
    <div className="meter">
      <div>
        <Icon aria-hidden />
        {label}
        <b>{valid ? value + (percent ? "%" : " KiB/s") : "Unavailable"}</b>
      </div>
      {percent &&
        (valid ? (
          <progress aria-label={label} max="100" value={value} />
        ) : (
          <div className="empty-meter" />
        ))}
    </div>
  );
}
