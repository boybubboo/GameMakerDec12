import { useEffect } from 'react';
import { AppPasswordGate } from './components/project/AppPasswordGate';
import { EditorShell } from './components/project/EditorShell';
import { ProjectBrowser } from './components/project/ProjectBrowser';
import { useMakerStore } from './store/useMakerStore';
import { hydrateCustomFonts } from './utils/vaults/customFontVault';
import { HudSvgFilters } from './utils/hud/hudMaterials';

export default function App() {
  const store = useMakerStore();

  useEffect(() => {
    void hydrateCustomFonts();
  }, []);

  return (
    <AppPasswordGate>
      <HudSvgFilters />
      {store.currentProject ? (
        <EditorShell store={store} />
      ) : (
        <ProjectBrowser store={store} />
      )}
    </AppPasswordGate>
  );
}

