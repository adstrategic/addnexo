import type { NextFunction, Request, Response } from "express";

import { getActivePeriod } from "../api/period/period.service.js";

export interface RequestContext {
  ano: number;
  mes: number;
  organizationId: string;
  userEmail: string;
  userId: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      context?: RequestContext;
    }
  }
}

export function getContext(req: Request): RequestContext {
  if (!req.context) {
    throw new Error("Request context missing: contextMiddleware must run first");
  }
  return req.context;
}

export async function contextMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  try {
    if (!req.auth?.session.activeOrganizationId || !req.auth.user.id) {
      next();
      return;
    }

    const organizationId = req.auth.session.activeOrganizationId;
    const userId = req.auth.user.id;
    const userEmail = req.auth.user.email;

    // A failed lookup must fail the request: guessing a month could file
    // movements in the wrong accounting period.
    const { ano, mes } = await getActivePeriod(userId, organizationId);

    req.context = {
      organizationId,
      userId,
      userEmail,
      mes,
      ano,
    };

    next();
  } catch (error) {
    next(error);
  }
}
