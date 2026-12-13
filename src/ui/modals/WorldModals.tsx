import { OFFICE_MAP_DATA } from '../../world/map/officeMapData';
import { movementCoordinator } from '../../world/engine/movement/MovementCoordinator';
import { playerRuntime } from '../../world/engine/playerRuntime';
import { useWorldStore } from '../../world/store/useWorldStore';
import { getAchievementDefinition } from '../../modules/activities/achievements';
import type { AchievementId } from '../../kernel/types/activity';
import { GIFT_CAMPAIGN_SCHEDULE_CHECK_MINUTES } from '../../kernel/types/giftCampaignSchedule';
import { officeBusinessTime } from '../../app/officeBusinessClock';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { OfficeInfoModal } from './OfficeInfoModal';
import { authAdapter } from '../../app/authAdapter';
import { networkAdapter } from '../../world/store/worldBindings';
import { useWorldProjection } from '../../world/store/useWorldProjection';
import { LazyGameCenterModal } from '../../modules/activities/minigames';
import { SEASONAL_EVENTS, useQuestsStore } from '../../modules/activities/quests';
import {
  EconomyAdminPanel,
  MarketModerationPanel,
  OFFICE_COLLECTIONS,
  ShopOffersPanel,
  useCommerceStore,
} from '../../modules/commerce';
import { LazyDeskEditorModal, LazyDeskShowcaseGallery } from '../../modules/customization';
import {
  DAILY_GAME_COIN_CAP,
  getGameCooldownRemainingMs,
  normalizeDailyCaps,
  useWalletStore,
} from '../../modules/economy';
import { hasPermission, LazyAdminConsoleModal, useIdentityStore } from '../../modules/identity';
import { GiftCampaignPanel } from '../../modules/social';
import { getManualCloudflareSnapshotRefresh, refreshOfficeSession } from '../../app/officeSession';
import {
  AdminAssetPanel,
  CatalogManagerPanel,
  getItemDefinition,
  ItemVoxelBadge,
  officeCatalog,
  useInventoryStore,
} from '../../modules/inventory';
import { Suspense, lazy, useMemo } from 'react';

const LazyShopInventoryModal = lazy(() => import('./ShopInventoryModal'));
const LazyLivingOfficeModal = lazy(() => import('./LivingOfficeModal'));

const remainingGameCooldown = (
  caps: Parameters<typeof getGameCooldownRemainingMs>[0],
  gameId: Parameters<typeof getGameCooldownRemainingMs>[1],
  at: number,
) => getGameCooldownRemainingMs(caps, gameId, at, undefined, officeBusinessTime().timeZone);

function GameCenterRoute() {
  const sessionUser = useIdentityStore((s) => s.sessionUser);
  const walletBalance = useWalletStore((s) => s.walletBalance);
  const dailyCaps = useWalletStore((s) => s.dailyCaps);
  return (
    <LazyGameCenterModal
      key={sessionUser?.id}
      refreshLeaderboard={getManualCloudflareSnapshotRefresh(sessionUser?.id)}
      canEarnOc={hasPermission(sessionUser, 'economy.earn')}
      walletBalance={walletBalance}
      dailyCaps={dailyCaps}
      dailyGameCoinCap={DAILY_GAME_COIN_CAP}
      normalizeDailyCaps={normalizeDailyCaps}
      remainingCooldown={remainingGameCooldown}
    />
  );
}

function DeskEditorRoute() {
  const sessionUser = useIdentityStore((s) => s.sessionUser);
  const playerId = sessionUser?.id ?? '';
  const nickname = useIdentityStore((s) => s.nickname);
  const inventory = useInventoryStore((s) => s.inventory);
  const assets = useInventoryStore((s) => s.inventoryAssets);
  const revisions = useInventoryStore((s) => s.catalogRevisions);
  const setActiveModal = useOfficeOverlayStore((s) => s.setActiveModal);
  const openDeskShowcase = useOfficeOverlayStore((s) => s.openDeskShowcase);
  const setActiveShopTab = useCommerceStore((s) => s.setActiveShopTab);
  return (
    <LazyDeskEditorModal
      playerId={playerId}
      nickname={nickname}
      inventory={inventory}
      assets={assets}
      canPublish={hasPermission(sessionUser, 'desk.edit.own')}
      ItemVoxelBadge={ItemVoxelBadge}
      getCatalogItemById={(id) => getItemDefinition(id, revisions)}
      openShop={() => {
        setActiveShopTab('shop');
        setActiveModal('shop');
      }}
      openDeskShowcase={() => openDeskShowcase()}
    />
  );
}

function DeskShowcaseRoute() {
  const player = useIdentityStore((state) => state.sessionUser);
  const visitedDeskId = useOfficeOverlayStore((state) => state.visitedDeskId);
  const select = useOfficeOverlayStore((state) => state.openDeskShowcase);
  const setActiveModal = useOfficeOverlayStore((state) => state.setActiveModal);
  const close = useOfficeOverlayStore((state) => state.closeActiveModal);
  const publicCollections = useCommerceStore((state) => state.publicShowcases);
  const revisions = useInventoryStore((state) => state.catalogRevisions);
  return (
    <LazyDeskShowcaseGallery
      actorId={player?.id}
      visitedDeskId={visitedDeskId}
      publicCollections={publicCollections}
      canPublish={hasPermission(player, 'desk.edit.own')}
      canVote={player?.accountType === 'employee' && hasPermission(player, 'world.interact.basic')}
      now={offerBusinessNow}
      timeZone={officeBusinessTime().timeZone}
      findItem={(id, version) => getItemDefinition(id, revisions, version || undefined)}
      badgeName={(id) => getAchievementDefinition(id as AchievementId)?.badgeLabelVi ?? id}
      close={close}
      select={select}
      openMyDesk={hasPermission(player, 'desk.claim') ? () => setActiveModal('deskEditor') : undefined}
      approach={(deskId) => {
        const desk = OFFICE_MAP_DATA.desks.find(({ id }) => id === deskId);
        if (!desk) return false;
        const world = useWorldStore.getState();
        if (world.sittingChairId) world.toggleSitChair();
        const route = movementCoordinator.approachTarget(
          playerRuntime.x,
          playerRuntime.z,
          deskId,
          desk.x,
          desk.z,
          OFFICE_MAP_DATA,
        );
        if (!route.ok) return false;
        playerRuntime.autoApproachActive = true;
        playerRuntime.autoApproachTargetId = deskId;
        return true;
      }}
    />
  );
}

function offerBusinessNow() {
  return officeBusinessTime().now;
}

const listEmployees = () => authAdapter.listEmployees();

function AdminConsoleRoute() {
  const sessionUser = useIdentityStore((s) => s.sessionUser);
  const activeSeasonalEvent = useQuestsStore((s) => s.activeSeasonalEvent);
  const catalogRevisions = useInventoryStore((s) => s.catalogRevisions);
  const catalog = useMemo(() => officeCatalog(catalogRevisions), [catalogRevisions]);
  const npcEnabled = useWorldProjection((s) => s.npcEnabled);
  return (
    <LazyAdminConsoleModal
      activeSeasonalEvent={activeSeasonalEvent}
      events={SEASONAL_EVENTS}
      listEmployees={listEmployees}
      employeeManagement={authAdapter.employeeManagement}
      administrationTools={[
        ...(hasPermission(sessionUser, 'admin.employees.manage')
          ? [{ id: 'assets' as const, label: 'Tài sản', content: <AdminAssetPanel /> }]
          : []),
        ...(hasPermission(sessionUser, 'admin.catalog.manage')
          ? [
              {
                id: 'catalog' as const,
                label: 'Danh mục',
                content: <CatalogManagerPanel collections={OFFICE_COLLECTIONS} />,
              },
            ]
          : []),
        ...(hasPermission(sessionUser, 'admin.office.configure')
          ? [
              {
                id: 'offers' as const,
                label: 'Ưu đãi',
                content: (
                  <ShopOffersPanel
                    catalog={catalog}
                    canAdmin
                    canBuy={false}
                    canGift={false}
                    walletBalance={0}
                    businessNow={offerBusinessNow}
                    timeZone={officeBusinessTime().timeZone}
                    activeEvent={activeSeasonalEvent}
                    refresh={refreshOfficeSession}
                  />
                ),
              },
            ]
          : []),
        ...(hasPermission(sessionUser, 'admin.economy.manage')
          ? [
              {
                id: 'economy' as const,
                label: 'Kinh tế',
                content: <EconomyAdminPanel refresh={refreshOfficeSession} />,
              },
            ]
          : []),
        ...(hasPermission(sessionUser, 'admin.market.moderate')
          ? [{ id: 'market' as const, label: 'Kiểm duyệt chợ', content: <MarketModerationPanel /> }]
          : []),
        ...(sessionUser && hasPermission(sessionUser, 'admin.gift.campaign')
          ? [
              {
                id: 'campaigns' as const,
                label: 'Chiến dịch quà',
                content: (
                  <GiftCampaignPanel
                    actorId={sessionUser.id}
                    catalog={catalog}
                    refresh={refreshOfficeSession}
                    now={offerBusinessNow}
                    timeZone={officeBusinessTime().timeZone}
                    scheduledCheckIntervalMinutes={
                      networkAdapter.mode === 'multiplayer' ? GIFT_CAMPAIGN_SCHEDULE_CHECK_MINUTES : undefined
                    }
                  />
                ),
              },
            ]
          : []),
      ]}
      npcEnabled={npcEnabled}
      updateNpcEnabled={
        networkAdapter.mode === 'multiplayer' ? networkAdapter.setNpcEnabled?.bind(networkAdapter) : undefined
      }
    />
  );
}

function ModalLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
    >
      <div className="rounded-xl border border-office-border bg-office-surface px-5 py-4 shadow-lg">
        <div className="flex items-center gap-2.5">
          <span
            className="h-4 w-4 rounded-full border-2 border-slate-300 border-t-office-ink motion-safe:animate-spin"
            aria-hidden="true"
          />
          <span className="text-sm font-semibold text-office-ink">Đang mở công cụ…</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Accessible DOM modals for world interactables (zero Drei <Html>).
 * Supports A01 Company Announcements, A03 Meeting Notes, and A06 9x9 Gomoku.
 */
export function WorldModals() {
  const activeModal = useOfficeOverlayStore((s) => s.activeModal);
  const closeActiveModal = useOfficeOverlayStore((s) => s.closeActiveModal);

  if (!activeModal) return null;

  if (activeModal === 'shop') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <LazyShopInventoryModal />
      </Suspense>
    );
  }

  if (activeModal === 'gameCenter' || activeModal === 'gomoku') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <GameCenterRoute />
      </Suspense>
    );
  }

  if (activeModal === 'deskShowcase') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <DeskShowcaseRoute />
      </Suspense>
    );
  }

  if (activeModal === 'deskEditor') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <DeskEditorRoute />
      </Suspense>
    );
  }

  if (activeModal === 'livingOffice') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <LazyLivingOfficeModal />
      </Suspense>
    );
  }

  if (activeModal === 'adminConsole') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <AdminConsoleRoute />
      </Suspense>
    );
  }

  if (activeModal === 'announcements' || activeModal === 'meetingNotes') {
    return <OfficeInfoModal activeModal={activeModal} closeActiveModal={closeActiveModal} />;
  }

  return null;
}
