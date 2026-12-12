import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import HomeView from '@/components/HomeView';
import { CATEGORY_KEYS, CATEGORY_LABELS } from '@/lib/category';

export const dynamic = 'force-dynamic';

export function generateMetadata({ params }: { params: { cat: string } }): Metadata {
  const cat = CATEGORY_KEYS.find((k) => k === params.cat);
  return { title: cat ? CATEGORY_LABELS[cat] : 'Not found' };
}

export default function CategoryPage({ params }: { params: { cat: string } }) {
  const category = CATEGORY_KEYS.find((k) => k === params.cat);
  if (!category) notFound();
  return <HomeView category={category} />;
}
