import { Request } from 'express';

export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
}

export function getPagination(req: Request, defaultLimit = 12, maxLimit = 100): PaginationParams {
  const rawPage = parseInt(String(req.query.page || '1'), 10);
  const rawLimit = parseInt(String(req.query.limit || String(defaultLimit)), 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
}

export function buildPaginatedResponse<T>(
  items: T[],
  total: number,
  pagination: PaginationParams
) {
  return {
    items,
    pagination: {
      total,
      page: pagination.page,
      limit: pagination.limit,
      totalPages: Math.max(1, Math.ceil(total / pagination.limit))
    }
  };
}
