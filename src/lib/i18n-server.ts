import { cookies } from "next/headers";
import { LANG_COOKIE_NAME, normalizeLang, type AppLanguage } from "./i18n";

/**
 * Reads the active UI language (`fa` | `ar` | `en`) from the `i2a_lang` cookie on the server
 * so SSR pages and `<html lang dir>` render immediately without RTL/LTR hydration flicker.
 */
export async function getServerLanguage(): Promise<AppLanguage> {
  try {
    const store = await cookies();
    return normalizeLang(store.get(LANG_COOKIE_NAME)?.value);
  } catch {
    return "fa";
  }
}
