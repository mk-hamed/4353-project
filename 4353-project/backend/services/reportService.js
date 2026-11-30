const AppError = require('../utils/AppError');
const repository = require('../repositories/reportRepository');

// HTML date inputs send calendar dates. Explicit timezone timestamps are also accepted.
function parseDate(value, name) {
  if (value === undefined) return null;
  if (typeof value !== 'string') throw new AppError(`${name} must be a date or timestamp`, 400);
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const timestamp = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value);
  const day = value.slice(0, 10);
  const calendarDate = new Date(`${day}T00:00:00.000Z`);
  if ((!dateOnly && !timestamp) || !Number.isFinite(calendarDate.getTime()) ||
      calendarDate.toISOString().slice(0, 10) !== day || Number(day.slice(0, 4)) < 1) {
    throw new AppError(`${name} must be a valid YYYY-MM-DD date or ISO timestamp with timezone`, 400);
  }
  const date = new Date(dateOnly ? `${value}T00:00:00.000Z` : value);
  if (!Number.isFinite(date.getTime())) throw new AppError(`${name} is invalid`, 400);
  return { date, dateOnly };
}

function parseFilters(query = {}) {
  const from = parseDate(query.from, 'from');
  const to = parseDate(query.to, 'to');
  // A calendar end date includes the entire UTC day, including sub-millisecond DB timestamps.
  const toExclusive = Boolean(to?.dateOnly);
  const end = to ? new Date(to.date.getTime() + (toExclusive ? 86400000 : 0)) : null;
  if (from && end && (toExclusive ? from.date >= end : from.date > end)) {
    throw new AppError('from must not be after to', 400);
  }
  let serviceId = null;
  if (query.serviceId !== undefined) {
    if (typeof query.serviceId !== 'string' || !/^[1-9]\d*$/.test(query.serviceId) ||
        Number(query.serviceId) > 2147483647) {
      throw new AppError('serviceId must be a positive integer up to 2147483647', 400);
    }
    serviceId = Number(query.serviceId);
  }
  return {
    from: from ? from.date.toISOString() : null,
    to: end ? end.toISOString() : null,
    toExclusive,
    serviceId,
  };
}

async function participation(query) {
  return { rows: await repository.participation(parseFilters(query)) };
}

async function services(query) {
  return { rows: await repository.services(parseFilters(query)) };
}

async function stats(query) {
  return repository.stats(parseFilters(query));
}

module.exports = { parseFilters, participation, services, stats };
