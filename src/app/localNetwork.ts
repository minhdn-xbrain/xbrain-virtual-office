import { MockNetworkAdapter, type MockNetworkAdapterOptions } from '../infrastructure/network/MockNetworkAdapter';
import { getCatalogItemById } from '../modules/inventory';
import { getChannelForZone, getNpcGiftThankYouLine, sanitizeChatMessage, shouldDeliverChatMessage } from '../modules/social';

export function createMockOfficeNetwork(options?: MockNetworkAdapterOptions): MockNetworkAdapter {
  return new MockNetworkAdapter({
    getChannelForZone,
    sanitizeChatMessage,
    shouldDeliverChatMessage,
    getNpcGiftThankYouLine: (nickname, itemId) => getNpcGiftThankYouLine(nickname, itemId, getCatalogItemById(itemId)),
  }, options);
}
