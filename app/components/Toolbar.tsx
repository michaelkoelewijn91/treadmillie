import { Button, FileButton } from "./Button";

interface ToolbarProps {
  treadmillConnected: boolean;
  watchConnected: boolean;
  canFollow: boolean;
  following: boolean;
  hasCsv: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleWatch: () => void;
  onGpx: (file: File) => void;
  onToggleRoute: () => void;
  onCsv: () => void;
}

export function Toolbar(p: ToolbarProps) {
  return (
    <div className="mb-2.5 flex flex-wrap gap-2.5">
      <Button color="sun" disabled={p.treadmillConnected} onClick={p.onConnect}>
        🔌 Connect treadmill
      </Button>
      <Button color="white" disabled={!p.treadmillConnected} onClick={p.onDisconnect}>
        Disconnect
      </Button>
      <Button color="bubblegum" onClick={p.onToggleWatch}>
        {p.watchConnected ? "⌚ Disconnect watch" : "⌚ Connect watch"}
      </Button>
      <FileButton accept=".gpx,application/gpx+xml" onFile={p.onGpx}>
        🗺️ Load GPX
      </FileButton>
      <Button color={p.following ? "coral" : "grass"} disabled={!p.canFollow} onClick={p.onToggleRoute}>
        {p.following ? "✋ Stop route" : "⛰️ Start route"}
      </Button>
      <Button color="white" disabled={!p.hasCsv} onClick={p.onCsv}>
        💾 CSV
      </Button>
    </div>
  );
}
