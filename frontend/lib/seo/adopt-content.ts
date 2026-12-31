import { BREED_TEMPERAMENT_MAP, type TemperamentTrait } from '@/lib/breedTemperaments';
import { ENERGY_LABEL, SIZE_LABEL, type BreedEntry } from './breeds';
import type { CityEntry } from './cities';
import type { Faq } from './structured-data';

/**
 * Wording for the /adopt pages, built from the breed and city lists.
 * The text is the CMO's change list of 2026-12-31 as amended by the CPO.
 */

const TRAIT_LABEL: Record<TemperamentTrait, string> = {
  'eager-to-please': 'Eager to please',
  intelligent: 'Intelligent',
  focused: 'Focused',
  adaptable: 'Adaptable',
  'independent-thinker': 'Independent thinker',
  loyal: 'Loyal',
  protective: 'Protective',
  confident: 'Confident',
  gentle: 'Gentle',
  sensitive: 'Sensitive',
  playful: 'Playful',
  'calm-indoors': 'Calm indoors',
  'alert-watchful': 'Alert and watchful',
  quiet: 'Quiet',
  'companion-driven': 'Companion-driven',
};

/** Top temperament tendencies for a breed, strongest first. */
export function breedTemperamentChips(breed: BreedEntry): string[] {
  const key = breed.temperamentKey ?? breed.name.toLowerCase();
  const map = BREED_TEMPERAMENT_MAP[key];
  if (!map) return [];
  return Object.entries(map)
    .filter(([, score]) => (score ?? 0) >= 2)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .slice(0, 5)
    .map(([trait]) => TRAIT_LABEL[trait as TemperamentTrait]);
}

export function breedFaqs(breed: BreedEntry, city?: CityEntry): Faq[] {
  const where = city ? `in ${city.city}, ${city.state}` : 'near you';
  const faqs: Faq[] = [
    {
      question: `How do I adopt a ${breed.name} ${where}?`,
      answer: `Browse the ${breed.plural} listed on this page, then follow the link to the rescue or shelter that has the dog. Each organization runs its own application. This page is updated about once a day, so check with the organization that a dog is still available. With DogYenta Pro, a paid plan, you can save your preferences and get a daily or weekly email of new matches.`,
    },
    {
      question: `How much does it cost to adopt a ${breed.name}?`,
      answer: `Each shelter or rescue sets its own adoption fee, and fees vary widely by organization, region and the dog's age. Many include spay or neuter, vaccinations and a microchip, so ask the organization what its fee covers. DogYenta charges no adoption fee and takes no part in the adoption itself.`,
    },
    {
      question: `Is a ${breed.name} a good fit for my home?`,
      answer: `${breed.plural} often suit ${breed.goodFor.slice(0, 3).join(', ').toLowerCase()}. Things to plan for: ${breed.considerations.slice(0, 2).join('; ').toLowerCase()}. These are breed tendencies, not promises about any one dog. DogYenta's free matching ranks dogs near you against what you tell us and writes up why your top matches fit.`,
    },
  ];
  if (city) {
    faqs.push({
      question: `Which rescues have ${breed.plural} in ${city.city}?`,
      answer: `Listings on this page come from shelters and rescue groups within about 50 miles of ${city.city}, ${city.state}, which can include organizations in nearby towns. The organization's name appears on the dog's card when it is provided.`,
    });
  }
  return faqs;
}

export function cityFaqs(city: CityEntry): Faq[] {
  return [
    {
      question: `Where can I adopt a dog in ${city.city}, ${city.state}?`,
      answer: `This page lists dogs posted by shelters and rescue groups within about 50 miles of ${city.city}. Most cards link to the organization that has the dog; where no working link is available, contact the organization named on the card. For a ranked shortlist, try DogYenta's free matching.`,
    },
    {
      question: `How often are ${city.city} dog listings updated?`,
      answer: `This page is updated about once a day from RescueGroups.org listings, so a dog shown here may already have been adopted. Confirm with the organization. DogYenta Pro, a paid plan, sends a daily or weekly email of new matches for the preferences you save.`,
    },
  ];
}

/** The line under a breed's name on its tile on the hub page. */
export function breedTileCaption(breed: Pick<BreedEntry, 'energy' | 'size'>): string {
  if (breed.energy === 'varies' && breed.size === 'varies') return 'Size and energy vary';
  return `${ENERGY_LABEL[breed.energy]} · ${SIZE_LABEL[breed.size]}`;
}

/** The "Weight · Lifespan" fact on a breed page. */
export function breedWeightAndLifespan(breed: Pick<BreedEntry, 'weight' | 'lifespan'>): string {
  if (breed.weight === 'Varies' && breed.lifespan === 'Varies') return 'Varies';
  if (breed.lifespan === 'Not listed') return breed.weight;
  return `${breed.weight} · ${breed.lifespan}`;
}

/** The note under the four fact cards on a breed page. */
export const BREED_FACTS_NOTE =
  "Breed notes are general tendencies, not a description of any one dog. Weight, life expectancy, energy and shedding are from the breed's registry page (American Kennel Club, or United Kennel Club where the AKC has none). Size uses DogYenta's search bands: small under 25 lbs, medium 25-50, large 50-90, XL 90 and over. Ask the shelter or rescue about an individual dog's health and how it is with children and other pets.";
