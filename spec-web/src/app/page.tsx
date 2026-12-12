import HomeView from '@/components/HomeView';

// Data comes from the API at request time (Next still caches each API call for an hour).
export const dynamic = 'force-dynamic';

export default function HomePage() {
  return <HomeView category={null} />;
}
