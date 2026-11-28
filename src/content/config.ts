import { defineCollection, z } from 'astro:content';

const specValue = z.union([z.string(), z.number(), z.boolean()]);

const devices = defineCollection({
  type: 'data',
  schema: z.object({
    /** Full marketing name, brand included. Also used to derive the URL slug. */
    name: z.string(),
    brand: z.string(),
    category: z.enum(['smartphones', 'laptops', 'tablets']),
    /** YYYY, YYYY-MM or YYYY-MM-DD */
    released: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/),
    image: z.string().optional(),
    /** Where the data came from. "sample" marks demo data, "manual" is never overwritten by ingestion. */
    source: z.string().default('sample'),
    updated: z.string().optional(),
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
