import { contextBridge, ipcRenderer } from 'electron';
import type { WmbApi } from '../shared/contracts.cjs';
const api: WmbApi = {
 checkForUpdates: () => ipcRenderer.invoke('updates:check'),
 downloadUpdate: () => ipcRenderer.invoke('updates:download'),
 cancelUpdate: () => ipcRenderer.invoke('updates:cancel'),
 installUpdate: () => ipcRenderer.invoke('updates:install'),
 onUpdateProgress: callback => {
   const listener = (_event: Electron.IpcRendererEvent, value: Parameters<typeof callback>[0]) => callback(value);
   ipcRenderer.on('updates:progress', listener);
   return () => ipcRenderer.removeListener('updates:progress', listener);
 },
 manageThemes: operation => ipcRenderer.invoke('themes:manage', operation),
 currentTheme: () => ipcRenderer.invoke('themes:current'),
 onThemeCommand: callback => {
   const listener = (_event:Electron.IpcRendererEvent, command:Parameters<typeof callback>[0]) => callback(command);
   ipcRenderer.on('themes:command', listener);
   return () => ipcRenderer.removeListener('themes:command', listener);
 },
 onPublicTheme: callback => {
   const listener = (_event:Electron.IpcRendererEvent, theme:Parameters<typeof callback>[0]) => callback(theme);
   ipcRenderer.on('themes:changed', listener);
   return () => ipcRenderer.removeListener('themes:changed', listener);
 },
 controlReady: () => ipcRenderer.send('control:ready'),
 requestControlClose: () => ipcRenderer.send('control:request-close'),
 importJson: language => ipcRenderer.invoke('sermons:import-json', language),
 importFolder: language => ipcRenderer.invoke('sermons:import-folder', language),
 onImportCommand: callback => {
   const listener = (_event: Electron.IpcRendererEvent, command: Parameters<typeof callback>[0]) => callback(command);
   ipcRenderer.on('sermons:import-command', listener);
   return () => ipcRenderer.removeListener('sermons:import-command', listener);
 },
 onImportProgress: callback => {
   const listener = (_event: Electron.IpcRendererEvent, value: Parameters<typeof callback>[0]) => callback(value);
   ipcRenderer.on('sermons:import-progress', listener);
   return () => { ipcRenderer.removeListener('sermons:import-progress', listener); };
 },
 listSermons: () => ipcRenderer.invoke('sermons:list'),
 getParagraphs: (id, language) => ipcRenderer.invoke('sermons:paragraphs', id, language),
 search: (query, options = false) => ipcRenderer.invoke('sermons:search', query, options),
 bookmarks: () => ipcRenderer.invoke('activity:bookmarks'),
 toggleBookmark: selection => ipcRenderer.invoke('activity:toggle-bookmark', selection),
 history: () => ipcRenderer.invoke('activity:history'),
 displays: () => ipcRenderer.invoke('projection:displays'),
 identifyDisplays: () => ipcRenderer.invoke('projection:identify'),
 onDisplaysChanged: callback => {
   const listener = (_event: Electron.IpcRendererEvent, list: Parameters<typeof callback>[0]) => callback(list);
   ipcRenderer.on('projection:displays-changed', listener);
   return () => ipcRenderer.removeListener('projection:displays-changed', listener);
 },
 closeProjection: () => ipcRenderer.invoke('projection:close'),
 openProjection: id => ipcRenderer.invoke('projection:open', id),
 stepLive: direction => ipcRenderer.invoke('projection:step', direction),
 onProjectionKey: callback => {
   const listener = (_event: Electron.IpcRendererEvent, key: Parameters<typeof callback>[0]) => callback(key);
   ipcRenderer.on('projection:key', listener);
   return () => ipcRenderer.removeListener('projection:key', listener);
 },
 setLive: selection => ipcRenderer.invoke('projection:set-live', selection),
 getLive: () => ipcRenderer.invoke('projection:get-live'),
 onLive: callback => {
   const listener = (_event: Electron.IpcRendererEvent, slide: Parameters<typeof callback>[0]) => callback(slide);
   ipcRenderer.on('projection:live', listener);
   return () => ipcRenderer.removeListener('projection:live', listener);
 },
 getSettings: () => ipcRenderer.invoke('settings:get'),
 saveSettings: settings => ipcRenderer.invoke('settings:save', settings),
 onSettings: callback => {
   const listener = (_event: Electron.IpcRendererEvent, settings: Parameters<typeof callback>[0]) => callback(settings);
   ipcRenderer.on('settings:changed', listener);
   return () => ipcRenderer.removeListener('settings:changed', listener);
 },
 onOpenPlugin: callback => { const listener = () => callback(); ipcRenderer.on('plugin:open', listener); return () => ipcRenderer.removeListener('plugin:open', listener); },
 pluginStatus: () => ipcRenderer.invoke('plugin:status'),
 pluginStart: (host, port) => ipcRenderer.invoke('plugin:start', host, port),
 pluginStop: () => ipcRenderer.invoke('plugin:stop'),
};
contextBridge.exposeInMainWorld('wmb', api);
