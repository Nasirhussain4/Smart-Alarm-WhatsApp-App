const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const {
  getAlarms,
  createAlarm,
  updateAlarm,
  toggleAlarm,
  deleteAlarm,
} = require('../controllers/alarmController');

const router = express.Router();

router.use(authMiddleware);

router.get('/', getAlarms);
router.post('/', createAlarm);
router.put('/:id', updateAlarm);
router.patch('/:id/toggle', toggleAlarm);
router.delete('/:id', deleteAlarm);

module.exports = router;
