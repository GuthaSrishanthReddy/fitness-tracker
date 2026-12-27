import { Request, Response, NextFunction } from "express";

export const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  const status =
    err.statusCode ||
    (err?.code === "P1001" ? 503 : 500);
  if (status >= 500) {
    console.error("Request failed", _req.method, _req.path, err.code ?? err.name);
  }

  if (status === 429 && err?.retryAfter) {
    res.setHeader("Retry-After", String(err.retryAfter));
  }

  res.status(status).json({
    success: false,
    message:
      err?.code === "P1001"
        ? "Database unreachable"
        : status === 500 ? "Internal server error" : err.message || "Request failed"
  });
};
