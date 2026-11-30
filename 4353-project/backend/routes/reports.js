const router = require('express').Router();
const { authenticate, requireAdmin } = require('../middleware/auth');
const reports = require('../services/reportService');

// Protect the entire module, including any future export handlers.
router.use(authenticate, requireAdmin);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/participation', async (req, res) => res.json(await reports.participation(req.query)));
router.get('/services', async (req, res) => res.json(await reports.services(req.query)));
router.get('/stats', async (req, res) => res.json(await reports.stats(req.query)));

module.exports = router;
