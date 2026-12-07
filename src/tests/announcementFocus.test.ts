import assert from 'node:assert/strict';
import test from 'node:test';
import { overlayManager } from '../ui/overlay/OverlayManager';
import {
  dismissAnnouncementOverlay,
  ownsAnnouncementFocusReturn,
  registerAnnouncementOverlay,
} from '../ui/overlay/announcementFocus';
import { clearOfficeOverlays, useOfficeOverlayStore } from '../ui/overlay/useOfficeOverlayStore';

test('announcement focus cannot cross an auth epoch, actor change, replacement, or logout', () => {
  const original = { actorId: 'guest:owned', sessionEpoch: 7, isPlaying: true, activeModal: null };
  assert.equal(ownsAnnouncementFocusReturn(original, original), true);
  assert.equal(ownsAnnouncementFocusReturn(original, { ...original, sessionEpoch: 8 }), false);
  assert.equal(ownsAnnouncementFocusReturn(original, { ...original, actorId: 'guest:another' }), false);
  assert.equal(ownsAnnouncementFocusReturn(original, { ...original, activeModal: 'meetingNotes' }), false);
  assert.equal(ownsAnnouncementFocusReturn(original, { ...original, actorId: null, isPlaying: false }), false);
});

test('announcement layout commits over stale passive registration without closing a replacement modal', (t) => {
  overlayManager.clearAll({ silent: true });
  clearOfficeOverlays();
  t.after(() => {
    overlayManager.clearAll({ silent: true });
    clearOfficeOverlays();
  });

  overlayManager.open({ id: 'popover:settings', kind: 'popover', dismissPolicy: 'escape' });
  useOfficeOverlayStore.setState({ activeModal: 'announcements', modalOpener: undefined });
  assert.equal(registerAnnouncementOverlay(), true);
  assert.equal(overlayManager.getTopmostOverlay()?.id, 'modal:announcements');
  assert.equal(overlayManager.isOpen('popover:settings'), false);
  assert.equal(dismissAnnouncementOverlay(), true);
  assert.equal(useOfficeOverlayStore.getState().activeModal, null);

  useOfficeOverlayStore.setState({ activeModal: 'announcements', modalOpener: undefined });
  assert.equal(registerAnnouncementOverlay(), true);
  useOfficeOverlayStore.setState({ activeModal: 'meetingNotes', modalOpener: undefined });
  overlayManager.open({ id: 'modal:meetingNotes', kind: 'modal', dismissPolicy: 'escape' });
  assert.equal(dismissAnnouncementOverlay(), false);
  assert.equal(registerAnnouncementOverlay(), false);
  assert.equal(useOfficeOverlayStore.getState().activeModal, 'meetingNotes');
  assert.equal(overlayManager.getTopmostOverlay()?.id, 'modal:meetingNotes');
});
