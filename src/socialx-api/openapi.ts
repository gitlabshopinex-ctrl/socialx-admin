import { ROUTES } from "./router";

type JsonSchemaish = Record<string, unknown>;

function schemaToFingerprint(schema: unknown): JsonSchemaish {
  if (!schema || typeof schema !== "object") return { type: "object" };
  const anySchema = schema as { _def?: { typeName?: string; values?: unknown[]; innerType?: unknown } };
  const def = anySchema._def;
  const typeName = def?.typeName ?? "";
  switch (typeName) {
    case "ZodString":
      return { type: "string" };
    case "ZodNumber":
      return { type: "number" };
    case "ZodBoolean":
      return { type: "boolean" };
    case "ZodEnum":
    case "ZodNativeEnum":
      return { type: "string", enum: (def?.values as unknown[]) ?? [] };
    case "ZodOptional":
      return schemaToFingerprint(def?.innerType);
    case "ZodDefault":
      return schemaToFingerprint(def?.innerType);
    default:
      return { type: "object" };
  }
}

function describeSchema(schema: unknown): JsonSchemaish {
  const zodAny = schema as { _def?: { shape?: () => Record<string, unknown> } };
  const shape = zodAny?._def?.shape;
  if (typeof shape !== "function") return schemaToFingerprint(schema);
  const raw = shape();
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const inner = value as { _def?: { typeName?: string; innerType?: unknown } };
    const isOptional = inner?._def?.typeName === "ZodOptional" || inner?._def?.typeName === "ZodDefault";
    properties[key] = {
      ...(isOptional ? schemaToFingerprint(inner?._def?.innerType) : schemaToFingerprint(value)),
      description: key,
    };
    if (!isOptional) required.push(key);
  }
  return {
    type: "object",
    properties,
    required,
    additionalProperties: false,
  };
}

export function buildOpenApiDocument(baseUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of ROUTES) {
    const openApiPath = `/${route.path.replace(/:([a-zA-Z]+)/g, "{$1}")}`;
    const item = (paths[openApiPath] ??= {});
    const parameters = Array.from(route.path.matchAll(/:([a-zA-Z]+)/g)).map((match) => ({
      name: match[1],
      in: "path",
      required: true,
      schema: { type: "string", format: "uuid" },
    }));
    item[route.method.toLowerCase()] = {
      summary: route.summary,
      description: `Required SocialX permission: \`${route.permission ?? "authenticated assertion token"}\`. ${
        route.mutating ? "This endpoint mutates SocialX state and is blocked during maintenance mode or emergency lockdown." : "Read-only endpoint."
      }`,
      operationId: `${route.method.toLowerCase()}_${route.path.replace(/[^a-zA-Z0-9]+/g, "_")}`,
      tags: [route.path.split("/")[0]],
      security: route.permission ? [{ adminAssertion: [] }] : [{ adminAssertion: [] }],
      parameters,
      ...(route.method === "GET"
        ? {
            parameters: [
              ...parameters,
              { name: "page", in: "query", schema: { type: "integer", default: 1 } },
              { name: "pageSize", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
              { name: "q", in: "query", schema: { type: "string" } },
            ],
          }
        : {}),
      ...(route.bodySchema && route.method !== "GET"
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: describeSchema(route.bodySchema) } },
            },
          }
        : {}),
      responses: {
        "200": {
          description: "Success",
          content: {
            "application/json": {
              schema: route.mutating
                ? { $ref: "#/components/schemas/MutationResult" }
                : { type: "object" },
            },
          },
        },
        "400": { description: "Validation failed" },
        "401": { description: "Assertion token missing, expired or invalid" },
        "403": { description: "Admin role lacks the required SocialX permission" },
        "404": { description: "Target resource not found on SocialX" },
        "409": { description: "Conflicting state or globally disabled feature" },
        "429": { description: "Administrative rate limit exceeded" },
        "503": { description: "SocialX is in maintenance mode or under emergency lockdown" },
      },
    };
  }

  return {
    openapi: "3.0.3",
    info: {
      title: "SocialX Platform API (Administrative surface)",
      version: "1.0.0",
      description:
        "The only supported way for the SocialX Super Admin Control Center to read or mutate SocialX data. Every request must carry a short-lived HS256 assertion token signed with the shared SOCIALX_API_SIGNING_SECRET. Roles are resolved from the signed token and permissions are enforced here, in the SocialX backend.",
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        adminAssertion: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "60-second assertion token minted by the Admin Console backend.",
        },
      },
      schemas: {
        MutationResult: {
          type: "object",
          required: ["ok", "action", "targetType", "targetId", "summary"],
          properties: {
            ok: { type: "boolean", enum: [true] },
            action: { type: "string" },
            targetType: { type: "string" },
            targetId: { type: "string" },
            summary: { type: "string" },
            effect: { type: "object", additionalProperties: true },
          },
        },
        ApiError: {
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                requiredPermission: { type: "string" },
                missing: { type: "array", items: { type: "string" } },
              },
            },
          },
        },
      },
    },
    paths,
  };
}
