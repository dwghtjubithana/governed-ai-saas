import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const errorResponse = isHttpException ? exception.getResponse() : null;
    const message =
      this.normalizeMessage(errorResponse) ?? 'Internal server error';

    // Log non-HTTP exceptions (500s) for debugging
    if (!isHttpException) {
      console.error(
        `[ExceptionFilter] Unhandled error on ${request.method} ${request.url}:`,
        exception instanceof Error ? exception.message : exception,
        exception instanceof Error ? exception.stack : '',
      );
    }

    response.status(status).json({
      statusCode: status,
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }

  private normalizeMessage(errorResponse: unknown): string | null {
    if (!errorResponse) {
      return null;
    }

    if (typeof errorResponse === 'string') {
      return errorResponse;
    }

    if (typeof errorResponse === 'object' && errorResponse !== null) {
      const responseObject = errorResponse as { message?: string | string[] };
      if (Array.isArray(responseObject.message)) {
        return responseObject.message.join('; ');
      }
      if (typeof responseObject.message === 'string') {
        return responseObject.message;
      }
    }

    return null;
  }
}
