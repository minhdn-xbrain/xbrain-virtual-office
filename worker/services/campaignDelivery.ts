import type { Env } from '../env';

export function automaticCampaignDeliveryEnabled(env: Pick<Env, 'GIFT_CAMPAIGN_AUTOMATIC_DELIVERY'>): boolean {
  return env.GIFT_CAMPAIGN_AUTOMATIC_DELIVERY !== 'false';
}
