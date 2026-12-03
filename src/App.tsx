import { useEffect } from 'react';
import { GameHud } from './components/GameHud';
import { WelcomeScreen } from './components/WelcomeScreen';
import { OfficeScene } from './scene/OfficeScene';
import { useGameStore } from './store/useGameStore';
import { UiInputBridge } from './ui/uiInputBridge';

export default function App() {
  const screen = useGameStore((state) => state.screen);
  const restoreSession = useGameStore((state) => state.restoreSession);
  const loginGuest = useGameStore((state) => state.loginGuest);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    void (async () => {
      const restored = await restoreSession();
      if (!active) return;
      if (!restored && params.get('autostart') === '1') {
        await loginGuest('Minh Tuấn');
      }
      if (useGameStore.getState().screen === 'title') {
        document.body.dataset.state = 'title';
      }
    })();
    return () => { active = false; };
  }, [loginGuest, restoreSession]);

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <UiInputBridge />
      <OfficeScene />
      {screen === 'title' ? <WelcomeScreen /> : <GameHud />}
    </div>
  );
}
