import { defineCollection, z } from 'astro:content';
import { CATEGORIES } from '../lib/metrics';

const specValue = z.union([z.string(), z.number(), z.boolean()]);

const devices = defineCollection({
  type: 'data',
  schema: z.object({
    /** Full marketing name, brand included. Also used to derive the URL slug. */
    name: z.string(),
    brand: z.string(),
    category: z.string().refine((c) => Object.keys(CATEGORIES).includes(c), 'Unknown category'),
    /** YYYY, YYYY-MM or YYYY-MM-DD */
    released: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/),
    image: z.string().optional(),
    /** Extra photos in display order. The first one is the main photo (same as "image"). */
    images: z.array(z.object({ src: z.string(), label: z.string().optional() })).optional(),
    /** New devices found by the automation stay off the site until published in the admin. */
    draft: z.boolean().optional(),
    /** Where the data came from. "sample" marks demo data, "manual" is never overwritten by ingestion. */
    source: z.string().default('sample'),
    updated: z.string().optional(),
    /** Optional search engine title and description, set in the admin. */
    seo: z.object({ title: z.string().optional(), description: z.string().optional() }).optional(),
    /** Set in the admin: show on the home page, and an optional availability label. */
    featured: z.boolean().optional(),
    status: z.enum(['upcoming', 'new', 'discontinued']).optional(),
    /** Numeric values used for highlighting winners and scoring. See src/lib/metrics.ts */
    metrics: z.record(z.number()).default({}),
    /** Free-form display specs grouped by section: { Display: { Panel: "OLED" } } */
    specs: z.record(z.record(specValue)).default({}),
    /** AI-written buying notes, generated from the specs above by scripts/enrich.mjs */
    analysis: z
      .object({
        summary: z.string(),
        pros: z.array(z.string()).default([]),
        cons: z.array(z.string()).default([]),
        bestFor: z.array(z.string()).default([]),
        model: z.string().optional(),
        hash: z.string().optional(),
        generated: z.string().optional(),
      })
      .optional(),
  }),
});

export const collections = { devices };
