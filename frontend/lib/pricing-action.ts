/**
 * The action a link into the pricing page can ask for: /pricing?action=upgrade
 * starts checkout once the visitor is signed in. Sign-in sends people back to
 * that address, so the name and value here must match the links that build it.
 */
export type PricingAction = 'upgrade';

export function readPricingAction(search: string): PricingAction | null {
  return new URLSearchParams(search).get('action') === 'upgrade' ? 'upgrade' : null;
}
