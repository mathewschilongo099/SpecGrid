'use client';

import { useCompare, type CompareItem } from '@/context/CompareContext';

export default function CompareToggle({
  device,
  size = 'sm',
  className = '',
}: {
  device: CompareItem;
  size?: 'sm' | 'lg';
  className?: string;
}) {
  const { has, toggle } = useCompare();
  const on = has(device.id);
  const sizing = size === 'lg' ? 'px-5 py-2.5 text-sm' : 'px-3 py-1.5 text-xs';
  const tone = on
    ? 'bg-indigo-600 text-white hover:bg-indigo-700 border-indigo-600'
    : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-800';
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle({ id: device.id, name: device.name, image: device.image });
      }}
      className={`relative z-10 rounded-full border font-semibold transition-colors ${sizing} ${tone} ${className}`}
    >
      {on ? '✓ Added' : '+ Compare'}
    </button>
  );
}
