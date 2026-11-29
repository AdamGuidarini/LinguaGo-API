import { beforeEach, describe, expect, vi, it } from 'vitest';
import { ITranslator } from '../interfaces/global-transation-interfaces';
import { TranslationValidator } from './TranslationValidator';

describe('TranslationValidator', () => {
  let translator: ITranslator;
  let validator: TranslationValidator;

  beforeEach(() => {
    translator = {
      getLanguages: vi.fn().mockResolvedValue([
        {
          code: 'foo',
          name: 'Foo',
          targets: ['bar', 'baz']
        }
      ]),
      translate: vi.fn()
    };

    validator = new TranslationValidator(translator);
  });

  describe('isPairValid', () => {
    it('should return true if the pair is valid', async () => {
      const isValid = await validator.isPairValid('foo', 'bar');

      expect(isValid).toBe(true);
    });

    it('should return false if the pair is invalid', async () => {
      const isValid = await validator.isPairValid('foo', 'tar');

      expect(isValid).toBe(false);
    });

    it('should throw an error if one occurs when retrieving languages', async () => {
      translator.getLanguages = vi.fn().mockRejectedValueOnce(new Error('Oh no'));

      await expect(validator.isPairValid('foo', 'tar')).rejects.toThrow()
    })
  });
});
