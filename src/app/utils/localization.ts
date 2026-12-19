import { t, translations, type LanguageCode } from '../i18n';

export type TranslationKey = keyof typeof translations.en;

export function lt(key: string, language: LanguageCode, variables?: Record<string, string | number>): string {
  const dictionary = translations[language] as unknown as Record<string, string>;
  const englishDictionary = translations.en as unknown as Record<string, string>;
  let value = dictionary[key] ?? englishDictionary[key] ?? key;
  if (variables) {
    for (const [name, replacement] of Object.entries(variables)) {
      value = value.replaceAll(`{{${name}}}`, String(replacement));
    }
  }
  return value;
}
