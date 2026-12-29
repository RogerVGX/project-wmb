import { dialog, ipcMain, MenuItem, type BrowserWindow } from 'electron';
import { writeFile } from 'node:fs/promises';
import type { ThemeCommand, ThemeOperation, ThemeReply } from '../shared/themes.cjs';
import { ThemeStore, exportThemes, themeFile, themeFilename } from './theme-store.cjs';

export function themeMenu(send: (action:ThemeCommand) => void) {
  const item = (label:string, command:ThemeCommand) => ({label,click:()=>send(command)});
  return new MenuItem({label:'Theme',submenu:[
    item('Open','open'), item('Batch import...','import'), {type:'separator'},
    item('Save current theme','save-file'), item('Batch export...','export'), {type:'separator'},
    item('Batch delete...','delete')
  ]});
}

export function registerThemes(control:BrowserWindow, output:()=>BrowserWindow|null, store:ThemeStore) {
  ipcMain.handle('themes:current', event => {
    if (event.sender!==control.webContents && event.sender!==output()?.webContents) throw Error('Acceso denegado');
    return store.current;
  });
  const filters = [{name:'Tema de Project WMB',extensions:['json']}];
  const changed = () => output()?.webContents.send('themes:changed',store.current);
  let busy = false;
  ipcMain.handle('themes:manage',async (event, op:ThemeOperation):Promise<ThemeReply> => {
    if (event.sender!==control.webContents) throw Error('Acceso denegado');
    if (op.type==='list') return {book:store.book};
    if (busy) throw Error('Ya hay una operación de temas en curso.');
    busy = true;
    try {
      switch (op.type) {
        case 'select':
          store.select(op.id);
          changed();
          // The operator already has the thumbnails, including embedded images.
          return {active:op.id};
        case 'save': store.save(op.theme); break;
        case 'delete': store.remove(op.ids); break;
        case 'open':
        case 'import': {
          const one = op.type==='open';
          const files = await dialog.showOpenDialog(control,{filters, title:one?'Abrir tema':'Importar temas',
            properties:one?['openFile']:['openFile','multiSelections']});
          if (files.canceled || !files.filePaths.length) return {};
          const result = await store.importFiles(files.filePaths,one);
          if (one && !result.errors.length) changed();
          return result;
        }
        case 'save-file': {
          const theme = store.current;
          const file = await dialog.showSaveDialog(control,{title:'Guardar tema actual',filters,defaultPath:themeFilename(theme)});
          if (file.canceled || !file.filePath) return {};
          await writeFile(file.filePath,themeFile(theme));
          return {message:'Tema guardado · '+theme.name};
        }
        case 'export': {
          const themes = store.selected(op.ids);
          const result = await dialog.showOpenDialog(control,{title:'Exportar temas',properties:['openDirectory','createDirectory']});
          if (result.canceled || !result.filePaths.length) return {};
          return await exportThemes(result.filePaths[0],themes);
        }
        default: throw Error('Operación de temas no válida');
      }
      changed();
      return {book:store.book};
    } finally { busy = false; }
  });
}
