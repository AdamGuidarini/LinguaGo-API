import { UpstreamError } from "../errors.ts";
import type { ILanguage, ITranslator } from "../interfaces/global-transation-interfaces.ts";

export class TranslationValidator {
  private readonly translator: ITranslator;

  constructor(translator: ITranslator) {
    this.translator = translator;
  }

  /**
  * Checks if a target is a valid match for source
  * @param source Source language
  * @param target Target language
  * @returns Whether or not a language pair of source and target is valid
  */
  async isPairValid(source: string, target: string): Promise<boolean> {
    let pairs;

    try {
      pairs = await this.translator.getLanguages();
    } catch (error) {
      throw UpstreamError.wrap(error, 'Could not languages');
    }

    const sourceLang: ILanguage | undefined = pairs.find((p) => p.code === source);

    return !!(sourceLang && sourceLang.targets?.includes(target));
  }
}
