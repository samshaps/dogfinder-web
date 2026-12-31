import type { Metadata } from 'next';
import { publicPageMetadata } from '@/lib/seo/site';

// The page itself is a client component, so its title, description and
// canonical address are set here.
export const metadata: Metadata = publicPageMetadata('pricing');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
