const { getCollection, parseId } = require('../config/database');
const { hashPassword, verifyPassword, signJwt } = require('../utils/crypto');
const { validateEmail } = require('../utils/validation');

function serializeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

async function register(req, res, next) {
  try {
    const name = req.body?.name?.trim();
    const email = req.body?.email?.trim().toLowerCase();
    const password = req.body?.password;

    if (!name || name.length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Name must be at least 2 characters long.',
      });
    }

    if (!validateEmail(email)) {
      return res.status(400).json({
        success: false,
        error: 'Please provide a valid email address.',
      });
    }

    if (!password || String(password).length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long.',
      });
    }

    const users = getCollection('Users');
    const existing = await users.findOne({ email });
    if (existing) {
      return res.status(409).json({
        success: false,
        error: 'An account with this email already exists.',
      });
    }

    const now = new Date();
    const newUser = {
      name,
      email,
      password: hashPassword(String(password)),
      createdAt: now,
      updatedAt: now,
    };

    const result = await users.insertOne(newUser);
    const createdUser = { ...newUser, _id: result.insertedId };

    const token = signJwt({
      userId: String(createdUser._id),
      email: createdUser.email,
      name: createdUser.name,
    });

    return res.status(201).json({
      success: true,
      token,
      user: serializeUser(createdUser),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        error: 'An account with this email already exists.',
      });
    }
    return next(error);
  }
}

async function login(req, res, next) {
  try {
    const email = req.body?.email?.trim().toLowerCase();
    const password = req.body?.password;

    if (!validateEmail(email) || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required.',
      });
    }

    const users = getCollection('Users');
    const user = await users.findOne({ email });

    if (!user || !verifyPassword(String(password), user.password)) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
    }

    const token = signJwt({
      userId: String(user._id),
      email: user.email,
      name: user.name,
    });

    return res.json({
      success: true,
      token,
      user: serializeUser(user),
    });
  } catch (error) {
    return next(error);
  }
}

async function getProfile(req, res, next) {
  try {
    const users = getCollection('Users');
    const user = await users.findOne({ _id: parseId(req.user.userId) });

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found.',
      });
    }

    return res.json({
      success: true,
      user: serializeUser(user),
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  register,
  login,
  getProfile,
};
