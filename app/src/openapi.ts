import type { OpenAPIV3 } from 'openapi-types';

/**
 * Central OpenAPI document for LinguaGo API.
 *
 * Served as JSON at GET /api-docs (express-openapi default docsPath) for SDK
 * codegen, and rendered as Swagger UI at /docs (see index.ts). To document an
 * endpoint, add a path entry here (path -> method -> operationId + responses);
 * the handler lives in the matching route file under src/paths/.
 */
export const apiDoc: OpenAPIV3.Document = {
  openapi: '3.0.3',
  info: {
    title: 'LinguaGo API',
    version: '1.0.0',
    description: 'Translation API proxying the Apertium and LibreTranslate backends.',
    license: { name: 'GPL-3.0-only' },
  },
  servers: [{ url: '/' }],
  security: [{ ApiKeyAuth: [] }],
  tags: [
    { name: 'meta', description: 'Service metadata and health' },
    { name: 'translators', description: 'Translation backends' },
    { name: 'translate', description: 'Translation endpoints' },
    { name: 'languages', description: 'Supported languages per backend' },
  ],
  paths: {
    '/': {
      get: {
        operationId: 'root',
        tags: ['root'],
        summary: 'Root endpoint, provides name and status',
        responses: {
          '200': {
            description: 'ok',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', example: 'linguago-api' },
                    status: { type: 'string', example: 'ok' }
                  }
                }
              }
            }
          }
        }
      }
    },
    '/health': {
      get: {
        operationId: 'health',
        tags: ['meta'],
        summary: 'Basic API health check',
        security: [],
        responses: {
          '200': {
            description: 'API is up and running',
            content: {
              'text/plain': {
                schema: {
                  type: 'string',
                  example: 'ok'
                }
              }
            }
          }
        }
      }
    },
    '/languages': {
      get: {
        operationId: 'listLanguages',
        tags: ['languages'],
        summary: 'Lists the languages and target pairs supported by a backend',
        parameters: [
          {
            name: 'translator',
            in: 'query',
            required: true,
            description: 'Backend whose languages to list',
            // plain string (not the enum) on purpose: an unknown value must
            // reach the route handler for the custom "translator must be one
            // of: ..." message, same as POST /translate's body field
            schema: { type: 'string', example: 'apertium' }
          }
        ],
        responses: {
          '200': {
            description: 'Supported languages and pairs',
            headers: {
              'X-Cache': {
                description: 'Whether the response was served from the cache. Only present when CACHE_ENABLED=true',
                schema: { type: 'string', enum: ['HIT', 'MISS'] }
              }
            },
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Language' }
                }
              }
            }
          },
          '400': {
            description: 'Missing or unknown translator'
          }
        }
      }
    },
    '/translators': {
      get: {
        operationId: 'listTranslators',
        tags: ['translators'],
        summary: 'List the available translation backends',
        responses: {
          '200': {
            description: 'Available translation backends',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Translator' },
                },
              },
            },
          },
        },
      },
    },
    '/translate': {
      post: {
        operationId: 'translate',
        tags: ['translate'],
        summary: 'Translates provided text from source to target',
        requestBody: {
          description: 'Text to translate, source/target languages, and which backend to use',
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UnifiedTranslationRequest' }
            }
          }
        },
        responses: {
          '200': {
            description: 'Translated successfully',
            headers: {
              'X-Cache': {
                description: 'Whether the response was served from the cache. Only present when CACHE_ENABLED=true',
                schema: { type: 'string', enum: ['HIT', 'MISS'] }
              }
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Translation' }
              }
            }
          },
          '400': {
            description: 'Invalid translator'
          }
        }
      }
    },
  },
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Key',
        description: 'Shared API key, sent on every request except /health and /docs.'
      }
    },
    schemas: {
      Translator: {
        type: 'string',
        enum: ['apertium', 'libretranslate'],
      },
      Language: {
        type: 'object',
        required: ['code', 'name'],
        properties: {
          code: { type: 'string', example: 'en' },
          name: { type: 'string', example: 'English' },
          targets: {
            type: 'array',
            items: { type: 'string' },
            example: ['es', 'fr'],
          },
        },
      },
      // POST /translate body: source/target/text plus the backend to use.
      // `translator` is a plain string here (not the enum) on purpose: an
      // unknown value must reach the route handler so it can return the
      // custom "translator must be one of: ..." message.
      // additionalProperties: false rejects unknown/typo'd fields. It must
      // sit on one flat schema: inside an allOf, each branch would only allow
      // the properties declared in that branch and reject the rest.
      UnifiedTranslationRequest: {
        type: 'object',
        required: ['source', 'target', 'text', 'translator'],
        additionalProperties: false,
        properties: {
          source: { type: 'string', minLength: 1, example: 'en' },
          target: { type: 'string', minLength: 1, example: 'es' },
          text: { type: 'string', minLength: 1, maxLength: 5000, example: 'Hello world' },
          translator: { type: 'string', example: 'apertium' },
        },
      },
      Translation: {
        type: 'object',
        required: ['source', 'target', 'result', 'original', 'translator'],
        properties: {
          source: { type: 'string' },
          target: { type: 'string' },
          result: { type: 'string' },
          original: { type: 'string' },
          confidence: { type: 'number' },
          alternatives: { type: 'array', items: { type: 'string' } },
          key: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
          translator: { $ref: '#/components/schemas/Translator' },
        },
      },
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: { type: 'string' },
        },
      },
    },
  },
};
