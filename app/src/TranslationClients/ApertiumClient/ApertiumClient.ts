import { UpstreamError } from '../../errors.ts';
import type {
  IApertiumLanguageCode,
  IApertiumLanguageNames,
  IApertiumResponse,
  IApertiumTranslationRepsonse
} from '../../interfaces/apertium-interfaces.ts';
import type { ILanguage, ITranslation, ITranslator } from '../../interfaces/global-transation-interfaces.ts';
import { Transaltor } from '../../interfaces/translator.ts';
import { HttpClient } from '../HttpClient/HttpClient.ts';

export class ApertiumClient extends HttpClient implements ITranslator {
  constructor(baseUrl: string) {
    super(baseUrl, undefined, 'Apertium');
  }

  /**
   * Retrieves all of Apertium's languages and pairs
   * @param locale Language locale, what language should the language names be in
   * @returns All Apertium languages and codes
   */
  async getLanguages(locale = 'eng'): Promise<ILanguage[]> {
    let listPairs: IApertiumLanguageCode[];
    const codes = new Set<string>();

    try {
      listPairs = (await this.get<IApertiumResponse<IApertiumLanguageCode[]>>('/listPairs')).responseData;
    } catch (error) {
      throw UpstreamError.wrap(error, 'Error retrieving language codes from Apertium');
    }

    listPairs.forEach((p) => codes.add(p.sourceLanguage));

    let namesResponse: IApertiumLanguageNames | IApertiumResponse<IApertiumLanguageNames>;

    try {
      namesResponse = await this.get<IApertiumLanguageNames | IApertiumResponse<IApertiumLanguageNames>>(
        `/listLanguageNames?locale=${locale}${codes.size > 0 ? '&languages=' : ''}${Array.from(codes.values()).join('+')}`
      );
    } catch (error) {
      throw UpstreamError.wrap(error, 'Error retrieving language names from Apertium');
    }

    // ScaleMT-style servers wrap every endpoint in responseData; tolerate a plain record too
    const langNames: IApertiumLanguageNames =
      (namesResponse as IApertiumResponse<IApertiumLanguageNames>).responseData ?? namesResponse as IApertiumLanguageNames;

    return Array.from(codes).map(
      (code) => ({
        code,
        // variant codes (e.g. eng_US, cat_pre2017) are not in the names DB — fall back to the base code
        name: langNames[code] ?? langNames[code.split('_')[0]],
        targets: listPairs
          .filter((pair) => pair.sourceLanguage === code)
          .map((pair) => pair.targetLanguage)
      })
    );
  }

  /**
   * Translates text from source language to target language
   * @param source Text's original language
   * @param target Text's target language
   * @param text Text to translate
   * @returns ITranslation for the provided arguments
   */
  async translate(source: string, target: string, text: string): Promise<ITranslation> {
    let apyTranslation: IApertiumResponse<IApertiumTranslationRepsonse>;

    try {
      apyTranslation = await this.get<IApertiumResponse<IApertiumTranslationRepsonse>>(
        '/translate',
        { langpair: `${source}|${target}`, q: text }
      );
    } catch (error) {
      throw UpstreamError.wrap(error, 'Error translating in Apertium');
    }

    return {
      source,
      target,
      result: apyTranslation.responseData.translatedText,
      original: text,
      translator: Transaltor.APERTIUM
    };
  };
}
