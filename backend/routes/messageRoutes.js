const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const {
  listScheduledMessages,
  createScheduledMessage,
  updateScheduledMessage,
  cancelScheduledMessage,
  retryScheduledMessage,
  deleteScheduledMessage,
  sendTestMessage,
  getMessageHistory,
  manageOptOut,
  listOptOuts,
  triggerSchedulerRun,
} = require('../controllers/messageController');

const router = express.Router();

router.use(authMiddleware);

router.get('/', listScheduledMessages);
router.post('/', createScheduledMessage);
router.get('/history', getMessageHistory);
router.post('/send-test', sendTestMessage);
router.post('/opt-out', manageOptOut);
router.get('/opt-outs', listOptOuts);
router.post('/scheduler/run', triggerSchedulerRun);
router.put('/:id', updateScheduledMessage);
router.post('/:id/cancel', cancelScheduledMessage);
router.post('/:id/retry', retryScheduledMessage);
router.delete('/:id', deleteScheduledMessage);

module.exports = router;
