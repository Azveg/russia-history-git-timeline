const BASE_PAGE_TITLE = 'Исторический атлас-хронограф (862–2000)';

/**
 * Формирует канонический URL текущей страницы с поддержкой всех публичных Deep Link параметров
 * (card, ruler, person, era, campaign, window), отсекая эфемерные фильтры ленты.
 */
export function buildCanonicalPageUrl(search = typeof window !== 'undefined' ? window.location.search : '', baseHref?: string): string {
  const baseUrl =
    baseHref ??
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '/');
  const params = new URLSearchParams(search);
  const canonicalParams = new URLSearchParams();

  const campaign = params.get('campaign')?.trim();
  const card = params.get('card')?.trim();
  const ruler = params.get('ruler')?.trim();
  const person = params.get('person')?.trim();
  const era = params.get('era')?.trim();
  const windowParam = params.get('window')?.trim();

  if (card) {
    if (campaign) canonicalParams.set('campaign', campaign);
    canonicalParams.set('card', card);
  } else if (ruler) {
    canonicalParams.set('ruler', ruler);
  } else if (person) {
    canonicalParams.set('person', person);
  } else if (era) {
    canonicalParams.set('era', era);
  } else if (campaign) {
    canonicalParams.set('campaign', campaign);
  } else if (windowParam && /^\d{1,4}[-–]\d{1,4}$/.test(windowParam)) {
    canonicalParams.set('window', windowParam.replace('–', '-'));
  }

  const serialized = canonicalParams.toString();
  return serialized ? `${baseUrl}?${serialized}` : baseUrl;
}

/**
 * Реактивно синхронизирует <link rel="canonical">, <meta property="og:url">,
 * <meta name="twitter:url"> и заголовок вкладки документа.
 */
export function syncSeoPageUrls(customTitle?: string | null): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const canonicalUrl = buildCanonicalPageUrl(window.location.search);

  let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonicalLink) {
    canonicalLink = document.createElement('link');
    canonicalLink.rel = 'canonical';
    document.head.appendChild(canonicalLink);
  }
  canonicalLink.href = canonicalUrl;

  let ogUrlMeta = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
  if (!ogUrlMeta) {
    ogUrlMeta = document.createElement('meta');
    ogUrlMeta.setAttribute('property', 'og:url');
    document.head.appendChild(ogUrlMeta);
  }
  ogUrlMeta.content = canonicalUrl;

  let twitterUrlMeta = document.querySelector<HTMLMetaElement>('meta[name="twitter:url"]');
  if (!twitterUrlMeta) {
    twitterUrlMeta = document.createElement('meta');
    twitterUrlMeta.setAttribute('name', 'twitter:url');
    document.head.appendChild(twitterUrlMeta);
  }
  twitterUrlMeta.content = canonicalUrl;

  if (customTitle !== undefined) {
    const trimmed = customTitle?.trim();
    document.title = trimmed ? `${trimmed} — Исторический атлас-хронограф` : BASE_PAGE_TITLE;
  }
}
