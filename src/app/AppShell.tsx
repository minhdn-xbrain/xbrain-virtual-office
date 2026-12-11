import { loginGuest, restoreSession } from './sessionLifecycle';
import { useEffect, useState } from 'react';
import { useIdentityStore } from '../modules/identity';
import { GameHud } from '../ui/hud/GameHud';
import { WelcomeScreen } from '../ui/modals/WelcomeScreen';
import { OfficeScene } from '../world/scene/OfficeScene';
import { useWorldStore } from '../world/store/useWorldStore';
import { UiInputBridge } from '../ui/overlay/uiInputBridge';

export default function AppShell() {
  const screen = useWorldStore((state) => state.screen);
  const sessionError = useIdentityStore((state) => state.sessionError);
  const [isRestoringSession, setIsRestoringSession] = useState(true);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    void (async () => {
      const restored = await restoreSession();
      if (!active) return;
      if (!restored && params.get('autostart') === '1') {
        await loginGuest('Minh Tuấn');
      }
      if (useWorldStore.getState().screen === 'title') {
        document.body.dataset.state = 'title';
      }
    })()
      .catch(() => {
        if (active) {
          useIdentityStore.setState({
            sessionError: 'Không thể khôi phục phiên văn phòng. Vui lòng thử đăng nhập lại.',
          });
        }
      })
      .finally(() => {
        if (active) setIsRestoringSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <UiInputBridge />
      {/* WebGL initialization can block the browser while session and room deadlines are running. */}
      {!isRestoringSession && <OfficeScene />}
      {screen === 'title' ? (
        <WelcomeScreen sessionError={sessionError} isRestoringSession={isRestoringSession} />
      ) : (
        <GameHud />
      )}
    </div>
  );
}
