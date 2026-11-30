const request = require('supertest');
const app = require('../app');

describe('GET /api/services/:id/alternatives', () => {
  test('returns recommendations for an existing service', async () => {
    const services = await request(app).get('/api/services');

    expect(services.statusCode).toBe(200);
    expect(services.body.length).toBeGreaterThan(0);

    const serviceId = services.body[0].id;

    const res = await request(app)
      .get(`/api/services/${serviceId}/alternatives`);

    expect(res.statusCode).toBe(200);
    expect(res.body.currentService.serviceId).toBe(serviceId);
    expect(typeof res.body.currentService.estimatedWait).toBe('number');
    expect(Array.isArray(res.body.alternatives)).toBe(true);
    expect(res.body.alternatives.length).toBeLessThanOrEqual(3);

    for (const alternative of res.body.alternatives) {
      expect(alternative.serviceId).not.toBe(serviceId);
      expect(alternative.minutesSaved).toBeGreaterThanOrEqual(5);
      expect(alternative.minutesSaved).toBe(
        res.body.currentService.estimatedWait -
        alternative.estimatedWait
      );

      const service = services.body.find(
        s => s.id === alternative.serviceId
      );

      expect(service.status).toBe('open');
    }
  });

  test('returns 404 for an unknown service', async () => {
    const res = await request(app)
      .get('/api/services/2147483648/alternatives');

    expect(res.statusCode).toBe(404);
  });

  test('returns 400 for an invalid service ID', async () => {
    const res = await request(app)
      .get('/api/services/invalid/alternatives');

    expect(res.statusCode).toBe(400);
  });
});