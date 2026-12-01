const User = require("../models/User");
const AppError = require("../utils/appError");
const { signToken } = require("../utils/jwt");

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
  };
}

function sendAuthentication(response, statusCode, user) {
  response.status(statusCode).json({
    status: "success",
    data: {
      token: signToken(user.id),
      user: publicUser(user),
    },
  });
}

async function register(request, response, next) {
  try {
    const { username, email, password } = request.body;
    if (!username || !email || !password) {
      return next(
        new AppError("Username, email, and password are required", 400),
      );
    }
    const user = await User.create({ username, email, password, role: "user" });
    return sendAuthentication(response, 201, user);
  } catch (error) {
    return next(error);
  }
}

async function login(request, response, next) {
  try {
    const { email, password } = request.body;
    if (!email || !password) {
      return next(new AppError("Email and password are required", 400));
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select(
      "+password +active",
    );
    if (!user || !user.active || !(await user.verifyPassword(password))) {
      return next(new AppError("Email or password is incorrect", 401));
    }
    return sendAuthentication(response, 200, user);
  } catch (error) {
    return next(error);
  }
}

function getCurrentUser(request, response) {
  response.json({
    status: "success",
    data: { user: publicUser(request.user) },
  });
}

module.exports = { register, login, getCurrentUser };
