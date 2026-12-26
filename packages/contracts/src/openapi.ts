import { z } from 'zod';
import { errorsOf } from './access.ts';
import { ERRORS, ErrorAnswer } from './errors.ts';
import { ROUTE_IDS, ROUTES, type RouteEntry } from './routes.ts';
import { SHAPES } from './shapes/index.ts';
import { FullAttempt } from './shapes/practice.ts';
import { ScenarioContent } from './shapes/scenario.ts';

type Json = Record<string, unknown>;

/** The route list as an OpenAPI 3.1 document. Made only from ROUTES, so it cannot say anything else. */
export function openApi() {
  const schemas: Json = {};
  const responses: Json = {};
  for (const [id, shape] of Object.entries({ ...SHAPES, ScenarioContent, FullAttempt, ErrorAnswer })) {
    // Session is Me; one name is enough.
    if (id !== 'Session') z.globalRegistry.add(shape, { ...shape.meta(), id });
  }

  /** Named shapes go to "components" once; everything else is written where it is used. */
  function schemaOf(shape: z.ZodType, io: 'input' | 'output'): unknown {
    const wrapped = z.toJSONSchema(z.strictObject({ it: shape }), { io, unrepresentable: 'any' });
    const moved = JSON.parse(JSON.stringify(wrapped).replaceAll('"#/$defs/', '"#/components/schemas/')) as {
      $defs?: Record<string, Json>;
      properties: { it: unknown };
    };
    for (const [name, { id: _, ...definition }] of Object.entries(moved.$defs ?? {})) {
      const known = schemas[name];
      if (known && JSON.stringify(known) !== JSON.stringify(definition))
        throw new Error(`${name} looks different when sent and when received`);
      schemas[name] = definition;
    }
    return moved.properties.it;
  }

  const inPlace = (where: 'path' | 'query', shape: z.ZodType | undefined) => {
    if (!(shape instanceof z.ZodObject)) return [];
    return Object.entries(shape.shape as Record<string, z.ZodType>).map(([name, value]) => ({
      name,
      in: where,
      required: where === 'path' || !value.safeParse(undefined).success,
      schema: schemaOf(value, 'input'),
    }));
  };
  const header = (name: string, description: string) => ({
    name,
    in: 'header',
    required: true,
    description,
    schema: { type: 'string' },
  });

  function answerOf({ output }: RouteEntry): Json {
    if (output instanceof z.ZodType) return { content: { 'application/json': { schema: schemaOf(output, 'output') } } };
    if (output.kind === 'nothing') return {};
    if (output.kind === 'file') return { content: { [output.type]: {} } };
    const events = Object.entries(output.events).map(([event, data]) => ({
      title: event,
      ...(schemaOf(data, 'output') as Json),
    }));
    return { content: { 'text/event-stream': { schema: { description: 'The data of each event', oneOf: events } } } };
  }

  /** Many routes share the same errors, so each set is written once. */
  function errorResponse(codes: readonly string[]): Json {
    const name = codes.join('.');
    responses[name] = {
      description: codes.join(', '),
      content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorAnswer' } } },
    };
    return { $ref: `#/components/responses/${name}` };
  }

  function operation(route: RouteEntry): Json {
    const signedIn = !route.roles.includes('public');
    const codes = Map.groupBy(errorsOf(route.id as (typeof ROUTE_IDS)[number]), (code) => ERRORS[code].status);
    const { body } = route;
    return {
      operationId: route.id,
      tags: [route.module],
      parameters: [
        ...inPlace('path', route.params),
        ...inPlace('query', route.query),
        ...(signedIn && route.method !== 'GET' ? [header('X-Anti-Forgery', 'The value from Me')] : []),
        ...(route.device
          ? [header('X-Device-Key', 'Proves this is the active device'), header('X-Device-No', 'Its number')]
          : []),
        ...(route.critical ? [header('X-Confirm', 'One-time code from a person’s click')] : []),
      ],
      ...(body && {
        requestBody: {
          required: true,
          content:
            body instanceof z.ZodType
              ? { 'application/json': { schema: schemaOf(body, 'input') } }
              : { [body.type]: {} },
        },
      }),
      responses: {
        [route.status]: { description: 'Success', ...answerOf(route) },
        ...Object.fromEntries([...codes].map(([status, list]) => [status, errorResponse(list)])),
      },
      security: signedIn ? [{ session: [] }] : [],
      'x-roles': route.roles,
      'x-scope': route.scope,
      'x-critical': route.critical,
      'x-copilot': route.copilot,
      'x-device': route.device,
      'x-guests': route.guests,
      'x-audit': route.audit,
      'x-limit': route.limit,
    };
  }

  schemaOf(ErrorAnswer, 'output');
  const paths: Record<string, Json> = {};
  for (const id of ROUTE_IDS) {
    const route: RouteEntry = ROUTES[id];
    const path = route.path.replace(/:(\w+)/g, '{$1}');
    paths[path] = { ...paths[path], [route.method.toLowerCase()]: operation(route) };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'CareSim',
      version: '1.10',
      description: 'Made from packages/contracts/src/routes.ts. Do not edit.',
    },
    tags: [...new Set(ROUTE_IDS.map((id) => ROUTES[id].module))].map((name) => ({ name })),
    paths,
    components: {
      schemas,
      responses,
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'cs_session' } },
    },
  };
}
