import "reflect-metadata";
import { Module, Controller, Get, Post, Put, Delete, Req, Res } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule, type OpenAPIObject } from "@nestjs/swagger";
import express, { type Request, type Response } from "express";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import { auth, learnerSession, env, log, rows, sql } from "../../../packages/database";
import { error } from "../../../packages/contracts";
import { routes, version, Problem } from "./routes";
import "./catalog";
import "./materials";
import "./workbooks";
import "./textbooks";
import "./textbook-intelligence";
import "./practice";
import "./personal";
import "./assessments";
import "./tutor";
import "./enrichment";
import "./words/routes";
import "./learning/routes";
import "./exams/routes";
import "./companion/coaching";
import "./companion/interviews";
import { registerRecordingRoutes } from "./recordings";
import { requestAccount } from "./sign-up";
function schema(s: z.ZodType) {
  const { $schema: _, ...json } = z.toJSONSchema(s, { target: "draft-2020-12" });
  return json;
}
function parameters(s: z.ZodType, where: string) {
  const json = schema(s);
  return Object.entries(json.properties ?? {}).map(([name, type]) => ({
    name,
    in: where,
    required: json.required?.includes(name) ?? false,
    schema: type,
  }));
}
const paths: Record<string, Record<string, unknown>> = {};
@Controller("api/v1")
class Api {
  @Get("health") async health() {
    await rows(sql`select 1`);
    return { ok: true };
  }
}
for (const r of routes) {
  const path = `/api/v1/${r.path.replace(/:(\w+)/g, "{$1}")}`;
  const name = `${r.method}_${r.path.replace(/[^a-z0-9]/g, "_")}`;
  const get = r.method === "GET";
  paths[path] ??= {};
  const group = paths[path];
  group[r.method.toLowerCase()] = {
    operationId: name,
    tags: [r.path.split("/")[0]],
    parameters: [
      ...parameters(r.params, "path"),
      ...(get ? parameters(r.input, "query") : []),
      ...(r.output ? [] : [{ name: "Range", in: "header", schema: { type: "string" } }]),
    ],
    ...(!get && r.method !== "DELETE"
      ? { requestBody: { content: { "application/json": { schema: schema(r.input) } } } }
      : {}),
    responses: {
      200: {
        description: "Success",
        content: r.output
          ? { "application/json": { schema: schema(r.output) } }
          : Object.fromEntries(
              ["audio/mpeg", "image/jpeg", "image/png", "application/pdf"].map((type) => [
                type,
                { schema: { type: "string", format: "binary" } },
              ]),
            ),
      },
      ...(r.output
        ? {}
        : { 206: { description: "Partial file" }, 416: { description: "Invalid byte range" } }),
      default: { description: "Error", content: { "application/json": { schema: schema(error) } } },
    },
  };
  Object.defineProperty(Api.prototype, name, {
    configurable: true,
    value: async (req: Request, res: Response) => {
      const start = performance.now();
      res.set("Cache-Control", "private, no-store");
      try {
        if (!get && req.headers.origin && !env.ALLOWED_ORIGINS.includes(req.headers.origin))
          throw new Problem(403, "Origin not allowed");
        const session = await learnerSession(fromNodeHeaders(req.headers));
        if (!session) throw new Problem(401, "Authentication required");
        res.status(200);
        const output = await r.execute({ req, res, owner: session.user.id, v: await version() });
        if (!res.headersSent && !res.destroyed) res.json(output);
      } catch (e) {
        const problem = e instanceof Problem ? e : new Problem(500, "Internal error");
        if (problem.status === 500)
          log.error({
            route: name,
            reason:
              e instanceof z.ZodError
                ? e.issues.map((i) => [i.path, i.code])
                : e instanceof Error && e.cause instanceof Error
                  ? e.cause.name
                  : e instanceof Error
                    ? e.name
                    : "unknown",
          });
        if (!res.headersSent)
          res.status(problem.status).json({ status: problem.status, error: problem.message });
      } finally {
        log.info({ route: name, status: res.statusCode, ms: Math.round(performance.now() - start) });
      }
    },
  });
  Req()(Api.prototype, name, 0);
  Res()(Api.prototype, name, 1);
  const decorator = { GET: Get, POST: Post, PUT: Put, DELETE: Delete }[r.method];
  decorator(r.path)(
    Api.prototype,
    name,
    Object.getOwnPropertyDescriptor(Api.prototype, name) as PropertyDescriptor,
  );
}
@Module({ controllers: [Api] })
class App {}
export async function application() {
  const app = await NestFactory.create(App, { logger: false, bodyParser: false, abortOnError: false });
  const server = app.getHttpAdapter().getInstance() as express.Express;
  server.disable("x-powered-by");
  app.enableCors({ credentials: true, origin: env.ALLOWED_ORIGINS });
  server.use("/api/auth", (req, _res, next) => {
    // Only the local web server may say who the client is (it overwrites the header
    // for every request). Anything else is identified by its socket address.
    const socket = req.socket.remoteAddress ?? "";
    const loopback = socket === "127.0.0.1" || socket === "::1" || socket === "::ffff:127.0.0.1";
    const claimed = req.headers["x-atlas-client-ip"];
    req.headers["x-atlas-client-ip"] = loopback && typeof claimed === "string" && claimed ? claimed : socket;
    delete req.headers["x-real-ip"];
    next();
  });
  // Before Better Auth, which answers everything else under this path.
  server.post("/api/auth/sign-up/request", express.json({ limit: "8kb" }), requestAccount);
  server.all("/api/auth/*splat", toNodeHandler(auth));
  // Raw audio uploads have their own size limit and parser; register before the JSON parser.
  registerRecordingRoutes(server);
  server.use(express.json({ limit: "512kb" }));
  server.use(((err, _req, res, _next) => {
    const status = err.status === 413 ? 413 : 400;
    res.status(status).json({ status, error: "Invalid request" });
  }) as express.ErrorRequestHandler);
  const doc = {
    openapi: "3.1.0",
    info: {
      title: "IELTS Atlas",
      version: "1.0",
      description:
        "Sign in via Better Auth POST /api/auth/sign-in/email with email and password. Use the returned session cookie.",
    },
    components: {
      securitySchemes: { cookie: { type: "apiKey", in: "cookie", name: "better-auth.session_token" } },
    },
    security: [{ cookie: [] }],
    paths: {
      ...paths,
      "/api/v1/health": { get: { security: [], responses: { 200: { description: "Database reachable" } } } },
    },
  } as OpenAPIObject;
  SwaggerModule.setup("docs", app, doc);
  return app;
}
