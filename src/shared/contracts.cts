import type { ThemeCommand, ThemeOperation, ThemeReply, PublicTheme } from './themes.cjs';
export type SermonSummary = { id: string; title: string; language: string; paragraphs: number };
export type ImportProgress = { completed: number; total: number; file: string };
export type ImportCommand = 'language' | 'json' | 'folder';
export type ImportResult = {
  imported: SermonSummary[];
  failed: { file: string; error: string }[];
};
export type Paragraph = { position: number; text: string };
export type SearchResult = { sermonId: string; title: string; language: string; position: number; text: string };
export type Selection = { sermonId: string; language: string; position: number; part?: number };
export type Slide = Selection & { title: string; text: string; parts?: number };
export type DisplayInfo = { id: number; label: string; primary: boolean; selected?: boolean; active?: boolean };
export type Theme = 'dark' | 'light' | 'night-blue';
export type FontWeight = 400 | 500 | 600 | 700 | 800;
export type ViewName = 'widescreen' | 'standard' | 'text' | 'text-aux-control';
export type HtmlOptions = {
  color: string | null;
  background: string | null;
  font: string;
  lineHeight: number;
  bold: boolean;
  horizontal: 'left' | 'center' | 'right';
  vertical: 'top' | 'middle' | 'bottom';
  transparent: boolean;
  noWrap: boolean;
  dataTag: boolean;
  image: string;
  format: 'jpeg' | 'png' | 'webp';
};
export type SearchOptions = { exact: boolean; whole: boolean; match: 'all' | 'any' };
export type Settings = {
  uiMode: 'light' | 'dark'; previewWidth: number; themesWidth: number;
  showCredit: boolean; pluginAutoStart: boolean; html: Record<ViewName, HtmlOptions>;
  theme: Theme; fontWeight: FontWeight; pluginFontWeight: FontWeight;
  sidebarWidth: number; sidebarCollapsed: boolean; splitEnabled: boolean; splitLimit: number;
  pluginHost: string; pluginPort: number; pluginInterval: number; viewCss: Record<ViewName, string>;
};
// Older clients may still save the complete pre-0.2 settings object.
type WorkspaceKeys = 'uiMode' | 'previewWidth' | 'themesWidth';
type SettingsInput = Omit<Settings,WorkspaceKeys> & Partial<Pick<Settings,WorkspaceKeys>>;
export type PluginStatus = { running: boolean; host: string; port: number; clients: number; urls: Record<ViewName, string> };
export type PresentationKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter';
export type AvailableUpdate = Readonly<{ tag_name: string; releaseUrl: string }>;
export type UpdateProgress =
  | { phase: 'manual' | 'available' | 'cancelled' | 'verifying' | 'installing' }
  | { phase: 'downloading'; received: number; total: number }
  | { phase: 'ready'; verified: boolean; message?: string }
  | { phase: 'error'; message: string };
export type WmbApi = {
  checkForUpdates(): Promise<AvailableUpdate | null>;
  downloadUpdate(): Promise<void>;
  cancelUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  onUpdateProgress(callback: (value: UpdateProgress) => void): () => void;
  manageThemes(operation: ThemeOperation): Promise<ThemeReply>;
  currentTheme(): Promise<PublicTheme>;
  onPublicTheme(callback: (theme: PublicTheme) => void): () => void;
  onThemeCommand(callback: (command: ThemeCommand) => void): () => void;
  controlReady(): void;
  requestControlClose(): void;
  importJson(language: string): Promise<SermonSummary | null>;
  importFolder(language: string): Promise<ImportResult | null>;
  onImportCommand(callback: (command: ImportCommand) => void): () => void;
  onImportProgress(callback: (progress: ImportProgress) => void): () => void;
  listSermons(): Promise<SermonSummary[]>;
  getParagraphs(id: string, language: string): Promise<Paragraph[]>;
  search(query: string, options?: boolean | SearchOptions): Promise<SearchResult[]>;
  bookmarks(): Promise<Slide[]>;
  toggleBookmark(selection: Selection): Promise<void>;
  history(): Promise<Slide[]>;
  displays(): Promise<DisplayInfo[]>;
  identifyDisplays(): Promise<void>;
  onDisplaysChanged(callback: (displays: DisplayInfo[]) => void): () => void;
  closeProjection(): Promise<void>;
  openProjection(displayId: number): Promise<void>;
  stepLive(direction: -1 | 1): Promise<void>;
  onProjectionKey(callback: (key: PresentationKey) => void): () => void;
  setLive(selection: Selection | null): Promise<void>;
  getLive(): Promise<Slide | null>;
  onLive(callback: (slide: Slide | null) => void): () => void;
  getSettings(): Promise<Settings>;
  saveSettings(settings: SettingsInput): Promise<Settings>;
  onSettings(callback: (settings: Settings) => void): () => void;
  onOpenPlugin(callback: () => void): () => void;
  pluginStatus(): Promise<PluginStatus>;
  pluginStart(host: string, port: number): Promise<PluginStatus>;
  pluginStop(): Promise<PluginStatus>;
};
