import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { getLang as getEngineLang, setLang as setEngineLang, type Lang } from '@/engine/i18n';

const LANG_KEY = 'war-game-lang';

type LanguageState = { lang: Lang; setLang: (lang: Lang) => void };

const LanguageContext = createContext<LanguageState>({ lang: 'en', setLang: () => undefined });

/**
 * Holds the chosen language (English until the player picks Arabic), saves it, and lays the
 * whole app out right-to-left for Arabic. Switching remounts the tree so every label re-renders.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(LANG_KEY)
      .then((saved) => {
        const next: Lang = saved === 'ar' ? 'ar' : 'en';
        setEngineLang(next);
        setLangState(next);
      })
      .catch(() => {
        setEngineLang('en');
        setLangState('en');
      });
  }, []);

  const setLang = useCallback((next: Lang) => {
    setEngineLang(next);
    setLangState(next);
    AsyncStorage.setItem(LANG_KEY, next).catch(() => undefined);
  }, []);

  if (!lang) return null;
  // Keep the engine on the chosen language even if its module was reloaded behind our back.
  if (getEngineLang() !== lang) setEngineLang(lang);
  return (
    <LanguageContext.Provider value={{ lang, setLang }}>
      <View
        key={lang}
        style={[
          { flex: 1 },
          Platform.OS === 'web' ? null : { direction: lang === 'ar' ? 'rtl' : 'ltr' },
        ]}
      >
        {children}
      </View>
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageState {
  return useContext(LanguageContext);
}
