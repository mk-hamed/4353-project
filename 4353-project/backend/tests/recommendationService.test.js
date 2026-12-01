jest.mock('../services/serviceService');
jest.mock('../services/queueService');

const {
  getServiceById,
  listServices,
} = require('../services/serviceService');

const { getQueueSummaries } = require('../services/queueService');
const { getAlternatives } = require('../services/recommendationService');
const AppError = require('../utils/AppError');

const services = [
  { id: 1, name: 'Service A', status: 'open' },
  { id: 2, name: 'Service B', status: 'open' },
  { id: 3, name: 'Service C', status: 'open' },
  { id: 4, name: 'Service D', status: 'closed' },
  { id: 5, name: 'Service E', status: 'open' },
  { id: 6, name: 'Service F', status: 'open' },
  { id: 7, name: 'Service G', status: 'open' },
];

const summaries = [
  { serviceId: 1, estimatedWaitMin: 30 },
  { serviceId: 2, estimatedWaitMin: 10 },
  { serviceId: 3, estimatedWaitMin: 15 },
  { serviceId: 4, estimatedWaitMin: 1 },
  { serviceId: 5, estimatedWaitMin: 28 },
  { serviceId: 6, estimatedWaitMin: 25 },
  { serviceId: 7, estimatedWaitMin: 20 },
];

beforeEach(() => {
  jest.resetAllMocks();

  getServiceById.mockResolvedValue(services[0]);
  listServices.mockResolvedValue(services);
  getQueueSummaries.mockResolvedValue(summaries);
});

describe('Smart service recommendations', () => {
  test('returns the current service information', async () => {
    const result = await getAlternatives(1);

    expect(result.currentService).toEqual({
      serviceId: 1,
      name: 'Service A',
      estimatedWait: 30,
    });
  });

  test('ranks alternatives by greatest time savings', async () => {
    const result = await getAlternatives(1);

    expect(result.alternatives.map(s => s.serviceId))
      .toEqual([2, 3, 7]);
  });

  test('excludes closed services', async () => {
    const result = await getAlternatives(1);

    expect(result.alternatives.some(s => s.serviceId === 4))
      .toBe(false);
  });

  test('excludes the current service', async () => {
    const result = await getAlternatives(1);

    expect(result.alternatives.some(s => s.serviceId === 1))
      .toBe(false);
  });

  test('excludes savings below five minutes', async () => {
    listServices.mockResolvedValue([
      services[0],
      services[4],
    ]);

    const result = await getAlternatives(1);

    expect(result.alternatives).toEqual([]);
  });

  test('accepts exactly five minutes of savings', async () => {
    listServices.mockResolvedValue([
      services[0],
      services[5],
    ]);

    const result = await getAlternatives(1);

    expect(result.alternatives[0].minutesSaved).toBe(5);
  });

  test('limits recommendations to three alternatives', async () => {
    const result = await getAlternatives(1);

    expect(result.alternatives).toHaveLength(3);
  });

  test('returns no alternatives when current service is fastest', async () => {
    getServiceById.mockResolvedValue(services[1]);

    const result = await getAlternatives(2);

    expect(result.alternatives).toEqual([]);
  });

  test('returns 404 for an unknown service', async () => {
    const error = new AppError('Service not found', 404);
    getServiceById.mockRejectedValue(error);

    await expect(getAlternatives(9999)).rejects.toBe(error);
  });

  test('handles a missing current queue summary', async () => {
    getQueueSummaries.mockResolvedValue([]);

    await expect(getAlternatives(1))
      .rejects.toThrow('Queue summary not found');
  });

  test('excludes services without wait-time estimates', async () => {
    getQueueSummaries.mockResolvedValue([
      { serviceId: 1, estimatedWaitMin: 30 },
    ]);

    const result = await getAlternatives(1);

    expect(result.alternatives).toEqual([]);
  });

  test('calculates minutes saved correctly', async () => {
    const result = await getAlternatives(1);

    expect(result.alternatives[0]).toEqual({
      serviceId: 2,
      name: 'Service B',
      estimatedWait: 10,
      minutesSaved: 20,
    });
  });

  test('uses service ID to resolve equal savings', async () => {
    getQueueSummaries.mockResolvedValue([
      { serviceId: 1, estimatedWaitMin: 30 },
      { serviceId: 2, estimatedWaitMin: 10 },
      { serviceId: 3, estimatedWaitMin: 10 },
    ]);

    const result = await getAlternatives(1);

    expect(result.alternatives.map(s => s.serviceId))
      .toEqual([2, 3]);
  });
});