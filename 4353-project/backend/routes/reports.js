const router = require("express").Router();
const { authenticate, requireAdmin } = require("../middleware/auth");
const reports = require("../services/reportService");
const AppError = require("../utils/AppError");
const { toCsv } = require("../utils/csv");

router.use(authenticate, requireAdmin);
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

const PARTICIPATION_COLS = [
  { key: "entryId", label: "Entry ID" },
  { key: "userId", label: "User ID" },
  { key: "email", label: "Email" },
  { key: "serviceId", label: "Service ID" },
  { key: "service", label: "Service" },
  { key: "joinedAt", label: "Joined At" },
  { key: "endedAt", label: "Ended At" },
  { key: "outcome", label: "Outcome" },
];
const SERVICES_COLS = [
  { key: "serviceId", label: "Service ID" },
  { key: "name", label: "Name" },
  { key: "description", label: "Description" },
  { key: "durationMin", label: "Duration (min)" },
  { key: "priority", label: "Priority" },
  { key: "status", label: "Status" },
  { key: "waiting", label: "Waiting" },
  { key: "served", label: "Served" },
  { key: "canceled", label: "Canceled" },
];
const STATS_COLS = [
  { key: "scope", label: "Scope" },
  { key: "serviceId", label: "Service ID" },
  { key: "name", label: "Service" },
  { key: "usersServed", label: "Users Served" },
  { key: "servedEntries", label: "Served Entries" },
  { key: "averageWaitMin", label: "Average Wait (min)" },
];

function getFormat(query) {
  const f = query.format;
  if (f === undefined || f === "json") return "json";
  if (f === "csv") return "csv";
  throw new AppError("format must be json or csv", 400);
}

function send(res, format, filename, data, columns, rows) {
  if (format === "csv") {
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${filename}.csv"`);
    return res.send(toCsv(columns, rows));
  }
  return res.json(data);
}

router.get("/participation", async (req, res) => {
  const format = getFormat(req.query);
  const data = await reports.participation(req.query);
  send(res, format, "participation", data, PARTICIPATION_COLS, data.rows);
});

router.get("/services", async (req, res) => {
  const format = getFormat(req.query);
  const data = await reports.services(req.query);
  send(res, format, "services", data, SERVICES_COLS, data.rows);
});

router.get("/stats", async (req, res) => {
  const format = getFormat(req.query);
  const data = await reports.stats(req.query);
  const rows = [
    {
      scope: "overall",
      serviceId: null,
      name: "All services",
      ...data.overall,
    },
    ...data.byService.map((s) => ({ scope: "service", ...s })),
  ];
  send(res, format, "stats", data, STATS_COLS, rows);
});

module.exports = router;
