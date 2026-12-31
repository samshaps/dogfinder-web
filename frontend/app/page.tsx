import type { Metadata } from 'next';
import HomePageClient from '@/components/HomePageClient';
import { absoluteUrl, PUBLIC_PAGES, publicPageMetadata } from '@/lib/seo/site';

const { title, description } = PUBLIC_PAGES.home;
const heroImage = absoluteUrl('/hero-dogyenta.png');

export const metadata: Metadata = {
  ...publicPageMetadata('home'),
  openGraph: {
    type: "website",
    url: absoluteUrl('/'),
    title,
    description,
    images: [
      {
        url: heroImage,
        width: 1240,
        height: 1240,
        alt: "Matchmaker surrounded by happy rescue dogs"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [heroImage]
  }
};

export default function HomePage() {
  try {
    return <HomePageClient />;
  } catch (error) {
    console.error('❌ HomePage error:', error);
    return (
      <div>
        <h1>Error loading page</h1>
        <p>Something went wrong: {error instanceof Error ? error.message : 'Unknown error'}</p>
      </div>
    );
  }
}