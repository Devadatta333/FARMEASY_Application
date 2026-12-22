import config from "../config/env.js";

export const errorHandler = (err, req, res, next) => {
  const statusCode = res.statusCode === 200 ? 500 : res.statusCode;

  console.error(`[Error Handler] ${err.message}`, err.stack);

  res.status(statusCode).json({
    message: err.message || "Internal Server Error",
    stack: config.nodeEnv === "production" ? null : err.stack,
  });
};

export const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};
