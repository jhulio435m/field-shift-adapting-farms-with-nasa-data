/** Offline catalogs shared with the API. Scientific values and IDs are never translated. */
import definitions from '../../backend/app/data/locales/languages.json';
import type { Language } from './types';

export const LANGUAGES = definitions as Array<{ code: Language; name: string; formatLocale: string; modelName: string; experimental: boolean; speechInput: boolean }>;
const catalogs: Partial<Record<Language, Record<string, string>>> = {};
const loaders = {
  pt: () => import('../../backend/app/data/locales/pt.json'),
  fr: () => import('../../backend/app/data/locales/fr.json'),
  hi: () => import('../../backend/app/data/locales/hi.json'),
  sw: () => import('../../backend/app/data/locales/sw.json'),
  qu: () => import('../../backend/app/data/locales/qu.json'),
};
export const languageLoaded = (language: Language) => language === 'en' || language === 'es' || Boolean(catalogs[language]);
export async function loadLanguage(language: Language): Promise<boolean> {
  if (languageLoaded(language)) return true;
  try {
    const data = await loaders[language as keyof typeof loaders]();
    catalogs[language] = data.default.translations;
    return true;
  } catch { return false; }
}
export const isLanguage = (code: unknown): code is Language => LANGUAGES.some(l => l.code === code);
export const formatLocale = (language: Language): string => LANGUAGES.find(l => l.code === language)?.formatLocale ?? 'en-US';
export const speechInputSupported = (language: Language): boolean => LANGUAGES.find(l => l.code === language)?.speechInput ?? false;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = new Map<Language, Array<{ regex: RegExp; tokens: string[]; target: string; weight: number }>>();
const cache = new Map<string, string>();

function templates(language: Language) {
  if (!patterns.has(language)) {
    const items = Object.entries(catalogs[language] ?? {}).flatMap(([source, target]) => {
      const tokens = source.match(/\{\{\d+\}\}/g) ?? [];
      const literal = source.replace(/\{\{\d+\}\}/g, '');
      if (!tokens.length || literal.trim().length < 5) return [];
      const parts = source.split(/(\{\{\d+\}\})/g);
      return [{ regex: new RegExp('^' + parts.map(part => /^\{\{\d+\}\}$/.test(part) ? '(.*?)' : escape(part)).join('') + '$', 's'), tokens, target, weight: literal.length }];
    }).sort((a,b) => b.weight-a.weight);
    patterns.set(language, items);
  }
  return patterns.get(language)!;
}

export function translateText(text: string, language: Language, depth = 0): string {
  if (language === 'es' || language === 'en' || !text) return text;
  const dictionary = catalogs[language] ?? {};
  if (dictionary[text]) return dictionary[text];
  const key = `${language}:${text}`;
  if (cache.has(key)) return cache.get(key)!;
  for (const pattern of templates(language)) {
    const match = pattern.regex.exec(text);
    if (match) {
      let result = pattern.target;
      pattern.tokens.forEach((token, index) => {
        const value = depth < 2 ? translateText(match[index+1], language, depth+1) : match[index+1];
        result = result.split(token).join(value);
      });
      if (cache.size > 2000) cache.clear();
      cache.set(key,result);
      return result;
    }
  }
  return text; // Explicit English fallback for uncatalogued text, never guessed scientific data.
}
const skip = new Set(['id','current_crop','irrigation','priority','soil_texture','status','source','data_source','terrain_source','model','models','scenario','alert_level','erosion_risk','water_demand_level','date','latest_ndvi_date','period','baseline_period','sampled_years','captured_at','persisted_at','endpoint','protocol','country_code','vegetation_status','key','sequence_roles']);
export function translatePayload<T>(value: T, language: Language, key=''): T {
  if (skip.has(key) || language === 'en' || language === 'es') return value;
  if (typeof value === 'string') return translateText(value, language) as T;
  if (Array.isArray(value)) return value.map(v => translatePayload(v,language,key)) as T;
  if (value && typeof value === 'object' && ['id','lat','lon','current_crop','name'].every(k => k in value)) return value;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,translatePayload(v,language,k)])) as T;
  return value;
}


export function conversationReply(message: string, language: Language): string | null {
  const normalized=message.toLocaleLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s]/gu,' ').trim().replace(/\s+/g,' ');
  if (['hola','hola yachabot','hi','hello','bonjour','salut','olá','ola','नमस्ते','namaste','habari','jambo','rimaykullayki','allin punchaw','allin punchay','allin p unchay'].includes(normalized)) {
    return language === 'es' ? '¡Hola! Soy YachaBot. ¿Qué te gustaría saber de tu parcela?' : translateText("Hi! I'm YachaBot. What would you like to know about your field?",language);
  }
  if (['qué','que','quoi','comment','não entendi','nao entendi','समझ नहीं आया','sielewi','imatataq'].includes(normalized)) {
    return language === 'es' ? 'Vamos paso a paso. ¿Qué quieres que te explique: la lluvia, qué sembrar o cómo cuidar la tierra?' : translateText("Let's take it step by step. What would you like me to explain: the rain, what to plant, or how to care for the soil?",language);
  }
  return null;
}
