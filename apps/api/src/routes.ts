import type { Request, Response } from "express";
import type { z } from "zod";
import { sql, rows, type Connection } from "../../../packages/database";
import type { Query } from "../../../packages/contracts";
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function one<T extends Record<string, unknown> = Record<string, unknown>>(
  q: ReturnType<typeof sql>,
  tx?: Connection,
) {
  const r = (await rows<T>(q, tx))[0];
  if (!r) throw new Problem(404, "Not found");
  return r;
}
export const limit = ({ limit, offset }: Query) => sql` limit ${limit} offset ${offset}`;
export const version = async () => String((await one(sql`select v from publication`)).v);
type Context = { owner: string; v: string; req: Request; res: Response };
type Route = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  params: z.ZodObject;
  input: z.ZodObject | z.ZodDiscriminatedUnion;
  output: z.ZodType | null;
  execute: (ctx: Context) => Promise<unknown>;
};
export const routes: Route[] = [];
export function route<P extends z.ZodObject, I extends Route["input"]>(
  method: Route["method"],
  path: string,
  params: P,
  input: I,
  output: Route["output"],
  run: (c: Context & { p: z.infer<P>; q: z.infer<I> }) => Promise<unknown>,
) {
  routes.push({
    method,
    path,
    params,
    input,
    output,
    async execute(ctx) {
      const p = params.safeParse(ctx.req.params),
        q = input.safeParse(method === "GET" ? ctx.req.query : (ctx.req.body ?? {}));
      if (!p.success || !q.success) throw new Problem(400, "Invalid parameters or body");
      const result = await run({ ...ctx, p: p.data as z.infer<P>, q: q.data as z.infer<I> });
      return output ? output.parse(JSON.parse(JSON.stringify(result))) : result;
    },
  });
}
