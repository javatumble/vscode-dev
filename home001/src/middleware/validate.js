function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const error = new Error(result.error.issues[0].message);
      error.status = 422;
      error.validationErrors = result.error.flatten().fieldErrors;
      return next(error);
    }
    req.validated = result.data;
    next();
  };
}

module.exports = { validate };
