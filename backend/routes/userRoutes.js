const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { register, login, getProfile } = require('../controllers/userController');

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.get('/me', authMiddleware, getProfile);

module.exports = router;
