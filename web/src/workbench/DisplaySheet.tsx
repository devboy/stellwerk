import { Choice, Sheet, Slider, Toggle } from '../design';
import type { Display } from './useDisplay';

const PANELS = [
  [0, 'Diagram'],
  [0.48, 'Both'],
  [1, 'Faceplates'],
] as const;

/** How the rack is shown. Nothing here changes the project. */
export function DisplaySheet({ display, rack, onClose }: { display: Display; rack: boolean; onClose(): void }) {
  const near = PANELS.find(([opacity]) => opacity === display.faceplateOpacity)?.[1] ?? '';
  return (
    <Sheet title="Display" onClose={onClose}>
      <div className="display-sheet" data-testid="display-sheet">
        <Choice
          titled
          label="Panels"
          value={near}
          options={PANELS.map(([, label]) => ({ value: label as string, label }))}
          onChange={label => display.setFaceplateOpacity(PANELS.find(item => item[1] === label)![0])}
        />
        <Slider
          label="Faceplates over diagram"
          min={0}
          max={1}
          step={0.01}
          value={display.faceplateOpacity}
          shown={`${Math.round(display.faceplateOpacity * 100)}%`}
          onChange={display.setFaceplateOpacity}
        />
        <Choice
          titled
          label="Cables"
          value={display.cablesShown}
          options={[
            { value: 'all', label: 'All cables' },
            { value: 'selected', label: 'Of the selection' },
            { value: 'none', label: 'None' },
          ]}
          onChange={display.setCablesShown}
        />
        <Choice
          titled
          label="Interface size"
          value={display.size}
          options={[
            { value: 'small', label: 'Small' },
            { value: 'normal', label: 'Normal' },
            { value: 'large', label: 'Large' },
            { value: 'largest', label: 'Largest' },
          ]}
          onChange={display.setSize}
        />
        <Choice
          titled
          label="3D sharpness"
          value={display.sharpness}
          options={[
            { value: 'full', label: 'Full' },
            { value: 'lighter', label: 'Lighter' },
          ]}
          onChange={display.setSharpness}
        />
        <Choice
          titled
          label="Frame rate"
          value={display.frameRate}
          options={[
            { value: 'steady', label: 'Steady 60' },
            { value: 'fastest', label: 'As fast as possible' },
          ]}
          onChange={display.setFrameRate}
        />
        <Toggle
          label={rack ? 'Studio around the rack' : 'Studio around the desk'}
          on={display.studioEnvironment}
          onChange={display.setStudioEnvironment}
        />
        <Toggle label="Animations" on={display.animations} onChange={display.setAnimations} />
        <Toggle
          label={rack ? 'Sounds of plugs and modules' : 'Sounds of plugs'}
          on={display.sounds}
          onChange={display.setSounds}
        />
        <Toggle label="Rulers in the flat view" on={display.showRulers} onChange={display.setShowRulers} />
        <Toggle label="Show the frame rate" on={display.meter} onChange={display.setMeter} />
      </div>
    </Sheet>
  );
}
