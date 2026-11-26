/** Projection-status label keys and tag colors shared by the audit page. */

export function statusColor(status: string): string {
  switch (status) {
    case "ready":
      return "green";
    case "failed":
      return "red";
    case "pending":
      return "orange";
    default:
      return "blue";
  }
}

export function statusLabelKey(status: string): string {
  switch (status) {
    case "ready":
      return "adminUsage.status_ready";
    case "pending":
      return "adminUsage.status_pending";
    case "queued":
      return "adminUsage.status_queued";
    case "running":
      return "adminUsage.status_running";
    case "failed":
      return "adminUsage.status_failed";
    default:
      return "adminUsage.status_unknown";
  }
}
