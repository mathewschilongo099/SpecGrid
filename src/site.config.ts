import admin from './data/admin.json';

// One place for the site's name, text and ad settings.
// Values saved in the admin dashboard (src/data/admin.json) override these defaults.
const defaults = {
  // Logo text is shown as: namePlain + nameAccent (the accent part is coloured).
  namePlain: 'Spec',
  nameAccent: 'Grid',
  tagline: 'Compare phones, laptops & tablets',
  description:
    'Compare phones, laptops and tablets side by side with full specifications, spec-by-spec winners and weighted scores.',
  // Public address of the site, like 'https://example.com'. Used for the sitemap and canonical links.
  url: '',
  // Google AdSense: your publisher id (like 'ca-pub-1234567890123456') once approved. Empty means no ads.
  adsenseClient: '',
  // Ad unit ids from AdSense, by slot name. Slots: 'top', 'home-mid', 'home-side'.
  adSlots: {} as Record<string, string>,
};

const saved = ((admin as { site?: Partial<typeof defaults> }).site ?? {}) as Partial<typeof defaults>;

export const SITE = {
  ...defaults,
  ...Object.fromEntries(Object.entries(saved).filter(([, v]) => v !== undefined && v !== '')),
  adSlots: { ...defaults.adSlots, ...(saved.adSlots ?? {}) },
} as typeof defaults;

export const siteName = SITE.namePlain + SITE.nameAccent;
