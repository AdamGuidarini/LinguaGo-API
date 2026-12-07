import type { Request, Response } from 'express';
import { isCachingTranslator } from '../cache/index.ts';
import { HttpError } from '../errors.ts';
import type { ILanguage, ITranslator } from '../interfaces/global-transation-interfaces.ts';
import { Transaltor } from '../interfaces/translator.ts';
import { translators } from '../translators.ts';

/**
 * Route file for GET /languages — the operation documented at
 * apiDoc.paths['/languages'] (operationId: listLanguages). Returns the
 * languages and target pairs of the backend named in the `translator`
 * query parameter.
 */
export default function languages() {
  return {
    GET: async (req: Request, res: Response<ILanguage[]>) => {
      const translator = req.query.translator;

      if (typeof translator !== 'string' ||
        !Object.values(Transaltor).includes(translator as Transaltor)) {
        throw new HttpError(400, `translator must be one of: ${Object.values(Transaltor).join(', ')}`);
      }

      const backend: ITranslator = translators[translator as Transaltor];

      if (isCachingTranslator(backend)) {
        const { value, hit } = await backend.getLanguagesWithStatus();

        res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
        res.json(value);
      } else {
        res.json(await backend.getLanguages());
      }
    }
  };
}
