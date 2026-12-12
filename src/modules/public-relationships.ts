// Only current editorial links between published endpoints. Fandom spoilers require an explicit disclosure.
export const publicEditorialLinks = `
  SELECT 'fandom'::text,fandom,'resource'::text,slug,'fandom-link'::text FROM public.fandom_resources WHERE NOT spoiler
  UNION ALL SELECT 'fandom',fandom,'archive',slug,'fandom-link' FROM public.fandom_archive WHERE NOT spoiler
  UNION ALL SELECT 'creator',c.slug,l->>'kind',l->>'slug','creator-link' FROM public.creator_catalog c CROSS JOIN LATERAL unnest(c.links) l
  UNION ALL SELECT 'pack',pack,kind,slug,'pack-item' FROM public.starter_pack_items
  UNION ALL SELECT 'pack',slug,'fandom',fandom,'pack-fandom' FROM public.starter_pack_catalog WHERE fandom IS NOT NULL
  UNION ALL SELECT 'resource',r.slug,'resource',a.slug,'alternative'
    FROM public.directory_alternative a JOIN public.directory_resource r ON r.id=a.resource_id
`;
