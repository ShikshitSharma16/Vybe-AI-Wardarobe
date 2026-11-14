export const notFoundHandler = (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API route not found',
  });
};

export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = err.statusCode || 500;
  console.error('Unhandled API error:', err);

  res.status(statusCode).json({
    success: false,
    message: err.message || 'An unexpected server error occurred',
  });
};

