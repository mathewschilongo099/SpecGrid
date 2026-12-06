export type CategoryKey = 'phones' | 'laptops' | 'smartwatches' | 'headphones' | 'tablets';

export const CATEGORY_KEYS: CategoryKey[] = ['phones', 'laptops', 'smartwatches', 'headphones'];

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  phones: 'Phones',
  laptops: 'Laptops',
  smartwatches: 'Smartwatches',
  headphones: 'Headphones',
  tablets: 'Tablets',
};

export const NAV_TABS = [
  { label: 'All', href: '/' },
  { label: 'Phones', href: '/c/phones' },
  { label: 'Laptops', href: '/c/laptops' },
  { label: 'Smartwatches', href: '/c/smartwatches' },
  { label: 'Headphones', href: '/c/headphones' },
  { label: 'Compare', href: '/compare' },
];

// The API does not report a category yet, so it is inferred from the product name.
// If the API gains a "category" field, replace this function with that value.
const RULES: [CategoryKey, RegExp][] = [
  ['smartwatches', /\b(watch|band|fit|ring)\b/i],
  ['headphones', /\b(buds?|headphones?|earbuds?|earphones?|airpods?|headset|pods?)\b/i],
  ['laptops', /(macbook|chromebook|notebook|laptop|thinkpad|zenbook|ideapad|vivobook)/i],
  ['tablets', /\b(tab|tablet|ipad|pad)\b/i],
];

export function inferCategory(name: string): CategoryKey {
  for (const [key, re] of RULES) if (re.test(name)) return key;
  return 'phones';
}
