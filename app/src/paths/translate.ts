import type { Request, Response } from 'express';
import { isCachingTranslator } from '../cache/index.ts';
import { HttpError, UpstreamError } from '../errors.ts';
import type { ITranslation, ITranslator } from '../interfaces/global-transation-interfaces.ts';
import { Transaltor } from '../interfaces/translator.ts';
import { translateLimiter } from '../rate-limiters.ts';
import { translators } from '../translators.ts';
import { parseTranslationBody } from '../validation.ts';
import { TranslationValidator } from '../validators/TranslationValidator.ts';

/**
 * Route file for POST /translate — the operation documented at
 * apiDoc.paths['/translate'] (operationId: translate). Routes to the
 * backend named in the `translator` field ("apertium" or "libretranslate").
 */
export default function translate() {
  return {
    POST: [translateLimiter, async (req: Request, res: Response<ITranslation>) => {
      const body: unknown = req.body;
      if (typeof body !== 'object' || body === null ||
        !('translator' in body) || typeof body.translator !== 'string' ||
        !Object.values(Transaltor).includes(body.translator as Transaltor)) {
        throw new HttpError(400, `translator must be one of: ${Object.values(Transaltor).join(', ')}`);
      }

      const { source, target, text } = parseTranslationBody(body);
      const translator: ITranslator = translators[body.translator as Transaltor];

      let isValid: boolean;

      try {
        const validator = new TranslationValidator(translator);

        isValid = await validator.isPairValid(source, target);
      } catch (error) {
        throw UpstreamError.wrap(
          error,
          'Error validating translation language pairs'
        );
      }

      if (!isValid) {
        throw new HttpError(
          400,
          `Invalid translation pair: source - ${source} cannot target ${target}`
        );
      }

      if (isCachingTranslator(translator)) {
        const { value, hit } = await translator.translateWithStatus(source, target, text);

        res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
        res.json(value);
      } else {
        res.json(await translator.translate(source, target, text));
      }
    }],
  };
}
