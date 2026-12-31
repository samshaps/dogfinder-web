import { notFound } from 'next/navigation';
import { getBreedBySlug } from '@/lib/seo/breeds';
import { getCityBySlug, cityLabel } from '@/lib/seo/cities';
import { BREED_CITY_PAGES_OPEN } from '@/lib/seo/site';
import { renderAdoptOgImage, OG_CONTENT_TYPE, OG_SIZE } from '@/lib/seo/og';

export const alt = 'Adoptable rescue dogs by breed and city on DogYenta';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ breed: string; city: string }> }) {
  const { breed: breedSlug, city: citySlug } = await params;
  const breed = getBreedBySlug(breedSlug);
  const city = getCityBySlug(citySlug);
  // No image for an address that is not a listed page.
  // Held back with the pages they belong to.
  if (!BREED_CITY_PAGES_OPEN || !breed || !city) notFound();
  return renderAdoptOgImage({
    eyebrow: city ? `Rescue dogs in ${cityLabel(city)}` : 'Rescue dogs for adoption',
    title: breed ? `Adopt a ${breed.name}` : 'Adopt a rescue dog',
    subtitle: city
      ? `${breed ? breed.plural : 'Dogs'} from shelters and rescues near ${city.city}, updated daily.`
      : 'Listings from shelters and rescues, updated daily.',
  });
}
