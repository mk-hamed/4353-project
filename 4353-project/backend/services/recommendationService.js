const { getServiceById, listServices } = require('./serviceService');
const { getQueueSummaries } = require('./queueService');
const AppError = require('../utils/AppError');

const MIN_SAVINGS = 5;
const MAX_ALTERNATIVES = 3;

async function getAlternatives(serviceId) {
  // Validate the selected service.
  const currentService = await getServiceById(serviceId);

  // Retrieve services and their existing wait-time estimates.
  const [services, summaries] = await Promise.all([
    listServices(),
    getQueueSummaries(),
  ]);

  const waitTimes = new Map(
    summaries.map(summary => [
      summary.serviceId,
      summary.estimatedWaitMin,
    ])
  );

  const currentWait = waitTimes.get(currentService.id);

  if (currentWait === undefined) {
    throw new AppError('Queue summary not found', 404);
  }

  // Find open services with meaningful wait-time savings.
  const alternatives = services
    .filter(service =>
      service.id !== currentService.id &&
      service.status === 'open' &&
      waitTimes.has(service.id)
    )
    .map(service => {
      const estimatedWait = waitTimes.get(service.id);

      return {
        serviceId: service.id,
        name: service.name,
        estimatedWait,
        minutesSaved: currentWait - estimatedWait,
      };
    })
    .filter(service => service.minutesSaved >= MIN_SAVINGS)
    .sort((a, b) =>
      b.minutesSaved - a.minutesSaved ||
      a.serviceId - b.serviceId
    )
    .slice(0, MAX_ALTERNATIVES);

  return {
    currentService: {
      serviceId: currentService.id,
      name: currentService.name,
      estimatedWait: currentWait,
    },
    alternatives,
  };
}

module.exports = { getAlternatives };