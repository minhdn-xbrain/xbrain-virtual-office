import { loginGuest, restoreSession } from './sessionLifecycle';
import { useEffect, useState } from 'react';
import { useIdentityStore } from '../modules/identity';
import { GameHud } from '../ui/hud/GameHud';
import { WelcomeScreen } from '../ui/modals/WelcomeScreen';
import { OfficeScene } from '../world/scene/OfficeScene';
import { useWorldStore } from '../world/store/useWorldStore';
import { UiInputBridge } from '../ui/overlay/uiInputBridge';

const restoreError = 'Không thể khôi phục phiên văn phòng. Bạn có thể thử lại phiên hiện tại.';

export default function AppShell() {
  const screen = useWorldStore((state) => state.screen);
  const sessionError = useIdentityStore((state) => state.sessionError);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const showRestoreRetry = sessionError === restoreError || (isRestoringSession && restoreAttempt > 0);

  const retrySession = () => {
    if (isRestoringSession) return;
    setIsRestoringSession(true);
    useIdentityStore.setState({ sessionError: '' });
    setRestoreAttempt((attempt) => attempt + 1);
  };

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    void (async () => {
      const restored = await restoreSession();
      if (!active) return;
      if (!restored && restoreAttempt === 0 && params.get('autostart') === '1') {
        await loginGuest('Minh Tuấn');
      }
      if (useWorldStore.getState().screen === 'title') {
        document.body.dataset.state = 'title';
      }
    })()
      .catch(() => {
        if (active) {
          useIdentityStore.setState({ sessionError: restoreError });
        }
      })
      .finally(() => {
        if (active) setIsRestoringSession(false);
      });
    return () => {
      active = false;
    };
  }, [restoreAttempt]);

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <UiInputBridge />
      {/* WebGL initialization can block the browser while session and room deadlines are running. */}
      {!isRestoringSession && <OfficeScene />}
      {screen === 'title' ? (
        <WelcomeScreen
          sessionError={sessionError}
          isRestoringSession={isRestoringSession}
          onRetrySession={showRestoreRetry ? retrySession : undefined}
        />
      ) : (
        <GameHud />
      )}
    </div>
  );
}
