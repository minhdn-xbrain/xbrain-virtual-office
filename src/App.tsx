import { useEffect } from 'react';
import { GameHud } from './components/GameHud';
import { WelcomeScreen } from './components/WelcomeScreen';
import { OfficeScene } from './scene/OfficeScene';
import { useGameStore } from './store/useGameStore';
import { UiInputBridge } from './ui/uiInputBridge';

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const enterOffice = useGameStore((s) => s.enterOffice);

  // Support ?autostart=1 for instant direct entry into gameplay
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && useGameStore.getState().screen === 'title') {
      enterOffice('Minh Tuấn');
    } else {
      document.body.dataset.state = useGameStore.getState().screen;
    }
  }, [enterOffice]);

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {/* Centralized V1 Input & Overlay Bridge */}
      <UiInputBridge />

      {/* Persistent 3D Voxel Office Viewport */}
      <OfficeScene />

      {/* Screen-specific Overlay */}
      {screen === 'title' ? <WelcomeScreen /> : <GameHud />}
    </div>
  );
}
