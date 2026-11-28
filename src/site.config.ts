// One place to change the site's name, text and ad settings.
export const SITE = {
  // Logo text is shown as: namePlain + namePlain accent (accent part is coloured).
  namePlain: 'Spec',
  nameAccent: 'Grid',
  tagline: 'Compare phones, laptops & tablets',
  description:
    'Compare phones, laptops and tablets side by side with full specifications, spec-by-spec winners and weighted scores.',
  // Google AdSense: paste your publisher id (like 'ca-pub-1234567890123456') once approved. Leave empty for no ads.
  adsenseClient: '',
  // Ad unit ids from AdSense, by slot name. Slots: 'top', 'home-mid', 'home-side'.
  adSlots: {} as Record<string, string>,
};

export const siteName = SITE.namePlain + SITE.nameAccent;
