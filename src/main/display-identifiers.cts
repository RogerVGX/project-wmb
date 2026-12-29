import { BrowserWindow } from 'electron';

// These windows are independent of the public output. Only the local ordinal
// enters the document, never a device name or other text from the system.
function badgePage(number: number) {
  const html = `<!doctype html><html lang="es"><head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>Pantalla ${number}</title>
    <style>
      body { margin:0; height:100vh; box-sizing:border-box; display:grid; place-content:center;
        text-align:center; color:#fff; background:#151824; border:2px solid #aaa0ff;
        font:600 10vh/1.3 "Segoe UI",sans-serif; letter-spacing:.15em }
      strong { font-size:62vh; line-height:1.05; letter-spacing:0 }
      span { color:#c5beff }
    </style></head><body><strong>${number}</strong><span>PANTALLA</span></body></html>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

export function createDisplayIdentifiers() {
  let badges: BrowserWindow[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    clearTimeout(timer);
    timer = undefined;
    const previous = badges;
    badges = [];
    for (const win of previous) if (!win.isDestroyed()) win.destroy();
  }

  async function show(displays: Electron.Display[]) {
    if (timer) { timer.refresh(); return; }
    if (badges.length || !displays.length) return;
    const group = badges;
    try {
      await Promise.all(displays.map(async ({bounds}, index) => {
        const height = Math.min(144, Math.floor(Math.min(bounds.height, bounds.width) / 4));
        const inset = Math.round(height / 5);
        const win = new BrowserWindow({
          x:bounds.x + inset, y:bounds.y + inset, width:Math.round(height * 1.25), height,
          frame:false, show:false, focusable:false, skipTaskbar:true, resizable:false,
          backgroundColor:'#151824', webPreferences:{sandbox:true, contextIsolation:true, nodeIntegration:false}
        });
        group.push(win);
        win.removeMenu();
        win.setIgnoreMouseEvents(true);
        win.setAlwaysOnTop(true,'screen-saver');
        await win.loadURL(badgePage(index+1));
      }));
      if (group !== badges) return; // A monitor changed while pages were loading.
      for (const win of group) win.showInactive();
      timer = setTimeout(clear,3000);
    } catch (error) {
      if (group !== badges) return;
      clear();
      throw error;
    }
  }

  return { show, clear };
}
