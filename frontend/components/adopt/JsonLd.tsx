import { serializeJsonLd } from '@/lib/seo/structured-data';

/**
 * Renders one or more JSON-LD objects. Serialized with `<` escaped so listing
 * text can never close the script tag.
 */
export default function JsonLd({ data }: { data: object | object[] }) {
  const items = Array.isArray(data) ? data : [data];
  return (
    <>
      {items.map((item, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(item) }}
        />
      ))}
    </>
  );
}
