// GET /api/usage and GET /api/quota-history.

import { fail, json, type Handler } from "../http.ts";
import { quotaHistory } from "../quotaHistory.ts";
import { usageReport } from "../usage.ts";

// The report takes longer than the other reads.
export const usage: Handler = (req, state) => ({
  ...json(
    200,
    usageReport(state.traffic, req.query.get("tz") ?? "", Date.now()),
  ),
  delay: 400,
});

export const history: Handler = (req, state) => {
  const windows = req.query.getAll("window");
  if (
    windows.length === 0 ||
    windows.length > 8 ||
    windows.some((id) => id === "" || id.length > 64)
  )
    return fail(400, "Name between one and eight quota windows");
  const raw = req.query.get("days");
  let days = 7;
  if (raw !== null && raw !== "") {
    days = /^[+-]?\d+$/u.test(raw) ? Number(raw) : Number.NaN;
    if (!(days >= 1 && days <= 30))
      return fail(400, "Ask for between 1 and 30 days of quota history");
  }
  return json(200, {
    history: quotaHistory(state.accounts, windows, days, Date.now()),
  });
};
