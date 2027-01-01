export type SpyLanguage = "pt" | "all" | "es" | "en";
export type SpyOfferCategory =
  | "all"
  | "infoproduto"
  | "ecommerce"
  | "app"
  | "instagram"
  | "whatsapp";
export type SpyMediaType = "all" | "video" | "image";
export type SpyProvider = "auto" | "direct" | "apify" | "searchapi";

export interface SpyExplorePrefs {
  country: string;
  language: SpyLanguage;
  offerCategory: SpyOfferCategory;
  mediaType: SpyMediaType;
  provider: SpyProvider;
  minDaysMode: string;
  customMinDays: string;
  targetCollectionId: string;
  groupByAdvertiser: boolean;
}

const EXPLORE_PREFS_KEY = "lucroads_spy_explore_prefs_v1";
const LEGACY_MIN_DAYS_KEY = "lucroads_spy_min_active_days_v1";

const VALID_COUNTRIES = new Set(["BR", "US", "PT", "ES", "ALL"]);
const VALID_LANGUAGES = new Set<SpyLanguage>(["pt", "all", "es", "en"]);
const VALID_OFFERS = new Set<SpyOfferCategory>([
  "all",
  "infoproduto",
  "ecommerce",
  "app",
  "instagram",
  "whatsapp",
]);
const VALID_MEDIA = new Set<SpyMediaType>(["all", "video", "image"]);
const VALID_PROVIDERS = new Set<SpyProvider>(["auto", "direct", "apify", "searchapi"]);
export const PRESET_DAYS_VALUES = new Set(["0", "3", "7", "10", "15", "30", "60"]);

export const DEFAULT_SPY_EXPLORE_PREFS: SpyExplorePrefs = {
  country: "BR",
  language: "pt",
  offerCategory: "all",
  mediaType: "all",
  provider: "auto",
  minDaysMode: "0",
  customMinDays: "10",
  targetCollectionId: "",
  groupByAdvertiser: true,
};

export function loadSpyExplorePrefs(): SpyExplorePrefs {
  const base: SpyExplorePrefs = { ...DEFAULT_SPY_EXPLORE_PREFS };
  try {
    const raw = localStorage.getItem(EXPLORE_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SpyExplorePrefs>;
      if (parsed.country && VALID_COUNTRIES.has(parsed.country)) base.country = parsed.country;
      if (parsed.language && VALID_LANGUAGES.has(parsed.language)) base.language = parsed.language;
      if (parsed.offerCategory && VALID_OFFERS.has(parsed.offerCategory)) {
        base.offerCategory = parsed.offerCategory;
      }
      if (parsed.mediaType && VALID_MEDIA.has(parsed.mediaType)) base.mediaType = parsed.mediaType;
      if (parsed.provider && VALID_PROVIDERS.has(parsed.provider)) base.provider = parsed.provider;
      if (typeof parsed.minDaysMode === "string") base.minDaysMode = parsed.minDaysMode;
      if (typeof parsed.customMinDays === "string") base.customMinDays = parsed.customMinDays;
      if (typeof parsed.targetCollectionId === "string") {
        base.targetCollectionId = parsed.targetCollectionId;
      }
      if (typeof parsed.groupByAdvertiser === "boolean") {
        base.groupByAdvertiser = parsed.groupByAdvertiser;
      }
      return base;
    }

    // Migração compatível com a chave antiga de dias mínimos
    const legacyDays = localStorage.getItem(LEGACY_MIN_DAYS_KEY);
    if (legacyDays) {
      if (PRESET_DAYS_VALUES.has(legacyDays)) {
        base.minDaysMode = legacyDays;
      } else {
        base.minDaysMode = "custom";
        base.customMinDays = legacyDays;
      }
    }
  } catch {
    // ignora erro em modo privado / storage indisponível
  }
  return base;
}

export function saveSpyExplorePrefs(prefs: SpyExplorePrefs, effectiveMinDays: number): void {
  try {
    localStorage.setItem(EXPLORE_PREFS_KEY, JSON.stringify(prefs));
    localStorage.setItem(LEGACY_MIN_DAYS_KEY, String(effectiveMinDays));
  } catch {
    // ignora erro em modo privado / storage indisponível
  }
}
