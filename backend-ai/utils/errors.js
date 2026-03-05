export class ApiError extends Error {
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends Error {
  constructor(message, details = null) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class OllamaConnectionError extends Error {
  constructor(host) {
    super(`Cannot connect to Ollama at ${host}`);
    this.name = 'OllamaConnectionError';
    this.statusCode = 503;
    Error.captureStackTrace(this, this.constructor);
  }
}