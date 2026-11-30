export function buildReportQuery({
  from = "",
  to = "",
  serviceId = "",
  format = "",
} = {}) {
  if (from && to && from > to)
    return { error: "The start date must not be after the end date." };
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (serviceId) params.set("serviceId", serviceId);
  if (format) params.set("format", format);
  const s = params.toString();
  return { query: s ? `?${s}` : "" };
}
