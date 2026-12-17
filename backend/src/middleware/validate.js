// Runs a Joi schema on req.body before the controller (NFR-04 input validation)
// Usage in a route: router.post('/caves', validate(createCaveSchema), conCreateCave)
export function validate(schema) {
    return (req, res, next) => {
        const { error, value } = schema.validate(req.body ?? {}, { // ?? {} so an empty request still hits "required" / min(1)
            abortEarly: false // collect every bad field, not just the first one
        });

        if (error) {
            const err = new Error(error.details.map(d => d.message).join('; '));
            err.status = 400;
            return next(err);
        }

        req.body = value; // cleaned version: trimmed, code uppercased, default land status added
        next();
    };
}