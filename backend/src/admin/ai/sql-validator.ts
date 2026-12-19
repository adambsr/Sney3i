import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { parse, toSql } from 'pgsql-ast-parser';

export const APPROVED_VIEWS: Record<string, readonly string[]> = {
  providers: ['provider_name', 'governorate', 'average_rating', 'review_count', 'service_count'],
  rated_providers: ['provider_name', 'governorate', 'average_rating', 'review_count', 'service_count'],
  services: ['service_title', 'status', 'price', 'created_at', 'category_name', 'subcategory_name'],
  requests: ['status', 'created_at', 'category_name', 'subcategory_name'],
  reports: ['status', 'created_at', 'item_type'],
  categories: ['category_name', 'active', 'request_count', 'popularity_rank'],
};

const AGGREGATES = new Set(['count', 'sum', 'avg', 'min', 'max']);
const COMPARISONS = new Set(['=', '<>', '!=', '<', '<=', '>', '>=']);

function unsafe(): never {
  throw new UnprocessableEntityException('Generated SQL is outside the approved analytical query format');
}

function object(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) unsafe();
  return value as Record<string, any>;
}

function keys(value: Record<string, any>, allowed: string[]): void {
  if (Object.keys(value).some(key => !allowed.includes(key))) unsafe();
}

@Injectable()
export class SqlValidator {
  validate(sql: string): string {
    if (typeof sql !== 'string' || !sql.trim() || sql.length > 4000) unsafe();
    let statements: any[];
    try { statements = parse(sql); } catch { unsafe(); }
    if (statements.length !== 1) unsafe();
    const statement = object(statements[0]);
    if (statement.type !== 'select') unsafe();
    keys(statement, ['type', 'columns', 'from', 'where', 'groupBy', 'orderBy', 'limit']);

    if (!Array.isArray(statement.from) || statement.from.length !== 1) unsafe();
    const from = object(statement.from[0]);
    keys(from, ['type', 'name']);
    if (from.type !== 'table') unsafe();
    const name = object(from.name);
    keys(name, ['schema', 'name']);
    if (name.schema !== 'ai_analytics' || typeof name.name !== 'string' || !APPROVED_VIEWS[name.name]) unsafe();
    const allowedColumns = new Set(APPROVED_VIEWS[name.name]);

    if (!Array.isArray(statement.columns) || statement.columns.length === 0 || statement.columns.length > 10) unsafe();
    const aliases = new Set<string>();
    for (const rawColumn of statement.columns) {
      const column = object(rawColumn);
      keys(column, ['expr', 'alias']);
      this.expression(column.expr, allowedColumns);
      if (column.alias !== undefined) {
        const alias = object(column.alias);
        keys(alias, ['name']);
        if (typeof alias.name !== 'string' || !/^[a-z_][a-z0-9_]{0,39}$/.test(alias.name)) unsafe();
        aliases.add(alias.name);
      }
    }
    if (statement.where !== undefined) this.expression(statement.where, allowedColumns, false);
    if (statement.groupBy !== undefined) {
      if (!Array.isArray(statement.groupBy) || statement.groupBy.length > 5) unsafe();
      for (const group of statement.groupBy) this.reference(group, allowedColumns);
    }
    if (statement.orderBy !== undefined) {
      if (!Array.isArray(statement.orderBy) || statement.orderBy.length > 5) unsafe();
      const orderColumns = new Set([...allowedColumns, ...aliases]);
      for (const rawOrder of statement.orderBy) {
        const order = object(rawOrder);
        keys(order, ['by', 'order', 'nulls']);
        if (order.order !== undefined && !['ASC', 'DESC'].includes(order.order)) unsafe();
        if (order.nulls !== undefined && !['FIRST', 'LAST'].includes(order.nulls)) unsafe();
        this.reference(order.by, orderColumns);
      }
    }
    if (statement.limit !== undefined) {
      const limit = object(statement.limit);
      keys(limit, ['limit']);
      const count = object(limit.limit);
      keys(count, ['type', 'value']);
      if (count.type !== 'integer' || !Number.isInteger(count.value) || count.value < 1 || count.value > 50) unsafe();
    }
    try { return toSql.statement(statement as any).trim(); } catch { unsafe(); }
  }

  private reference(raw: unknown, allowedColumns: Set<string>): void {
    const ref = object(raw);
    keys(ref, ['type', 'name']);
    if (ref.type !== 'ref' || typeof ref.name !== 'string' || !allowedColumns.has(ref.name)) unsafe();
  }

  private expression(raw: unknown, allowedColumns: Set<string>, aggregates = true): void {
    const expr = object(raw);
    switch (expr.type) {
      case 'ref':
        this.reference(expr, allowedColumns);
        return;
      case 'integer':
      case 'numeric':
        keys(expr, ['type', 'value']);
        if (typeof expr.value !== 'number' || !Number.isFinite(expr.value)) unsafe();
        return;
      case 'string':
        keys(expr, ['type', 'value']);
        if (typeof expr.value !== 'string' || expr.value.length > 100) unsafe();
        return;
      case 'boolean':
        keys(expr, ['type', 'value']);
        if (typeof expr.value !== 'boolean') unsafe();
        return;
      case 'null':
        keys(expr, ['type']);
        return;
      case 'unary':
        keys(expr, ['type', 'op', 'operand']);
        if (!['IS NULL', 'IS NOT NULL', 'NOT'].includes(expr.op)) unsafe();
        this.expression(expr.operand, allowedColumns, false);
        return;
      case 'binary':
        keys(expr, ['type', 'left', 'right', 'op']);
        if (!COMPARISONS.has(expr.op) && !['AND', 'OR'].includes(expr.op)) unsafe();
        this.expression(expr.left, allowedColumns, false);
        this.expression(expr.right, allowedColumns, false);
        return;
      case 'call': {
        if (!aggregates) unsafe();
        keys(expr, ['type', 'function', 'args']);
        const fn = object(expr.function);
        keys(fn, ['name']);
        if (typeof fn.name !== 'string' || !AGGREGATES.has(fn.name.toLowerCase())) unsafe();
        if (!Array.isArray(expr.args) || expr.args.length !== 1) unsafe();
        const arg = object(expr.args[0]);
        if (fn.name.toLowerCase() === 'count' && arg.type === 'ref' && arg.name === '*') {
          keys(arg, ['type', 'name']);
          return;
        }
        this.reference(arg, allowedColumns);
        return;
      }
      default:
        unsafe();
    }
  }
}
