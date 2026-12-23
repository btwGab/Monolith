/* Monolith shared application state, DOM refs, and cross-module navigation registry */

export const ICON_CHOICES = window.LIST_ICON_KEYS || [
  "star",
  "check",
  "play",
  "heart",
  "trophy",
  "flame",
  "gamepad",
  "pin",
  "gem",
  "bolt",
];
export const uiIcon = window.uiIcon || (() => "");
export const renderListIcon = window.renderListIcon || (() => "");
export const normalizeListIconKey = window.normalizeListIconKey || ((v) => v || "gem");
export const renderStarsSvg = window.renderStarsSvg || (() => "");
export const COLOR_CHOICES = [
  "#22c55e",
  "#3b82f6",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#a855f7",
  "#14b8a6",
  "#f97316",
  "#06b6d4",
  "#e5e7eb",
];

export const state = {
  library: null,
  mainTab: "library", // library | emulators | stats | manage
  libraryView: "home", // home | lists | hof | game | map (16-bit theme)
  selectedGameId: null,
  activeListId: null,
  statsSubTab: "overview", // overview | hof
  activityRangeDays: 14, // 14 | 30

  // Sidebar state
  sidebarGroupBy: "consoles", // consoles | lists
  sidebarQuery: "",
  collapsedGroups: new Set(),

  // Home All-Games shelf filters & open color popover
  consoleFilter: "all",
  sortBy: "title", // title | recent | playtime | rating | console
  openColorPopoverShelf: null,

  // Manage tab transfer mode
  transferMode: "move",

  // Live running games tracking
  runningGameIds: new Set(),

  // Modals
  pickerGameId: null,
  editingListId: null,
  editorIcon: ICON_CHOICES[0],
  editorColor: COLOR_CHOICES[0],
  integrateConsoleId: null,
  integrateCandidates: [],
  integrateSelectedExe: null,
  hofGameId: null,
  hofCompletionsDraft: 1,

  // Cover cache busting
  coverVersions: {},
  coverLoadFailed: new Set(),
};

export const els = {
  brandBtn: document.getElementById("brand-btn"),
  mainTabs: document.querySelectorAll(".main-tab"),
  fullscreenToggle: document.getElementById("fullscreen-toggle"),
  fullscreenToggleLabel: document.getElementById("fullscreen-toggle-label"),
  appearanceBtn: document.getElementById("appearance-btn"),
  rescanBtn: document.getElementById("rescan-btn"),

  sidebar: document.getElementById("library-sidebar"),
  sidebarHomeBtn: document.getElementById("sidebar-home-btn"),
  sidebarListsBtn: document.getElementById("sidebar-lists-btn"),
  sidebarHofBtn: document.getElementById("sidebar-hof-btn"),
  sidebarSearchInput: document.getElementById("sidebar-search-input"),
  sidebarSearchClear: document.getElementById("sidebar-search-clear"),
  sidebarGroupTabs: document.querySelectorAll("[data-sidebar-group]"),
  sidebarTree: document.getElementById("sidebar-tree"),
  mainCanvas: document.getElementById("main-canvas"),

  // Appearance 3D toggle
  cover3dToggle: document.getElementById("cover-3d-toggle"),

  // Hall of Fame Modal
  hofModal: document.getElementById("hof-modal"),
  hofModalClose: document.getElementById("hof-modal-close"),
  hofModalTitle: document.getElementById("hof-modal-title"),
  hofModalSub: document.getElementById("hof-modal-sub"),
  hofForm: document.getElementById("hof-form"),
  hofCompletedCheck: document.getElementById("hof-completed-check"),
  hofDetailsFields: document.getElementById("hof-details-fields"),
  hofDateInput: document.getElementById("hof-date-input"),
  hofCountDec: document.getElementById("hof-count-dec"),
  hofCountVal: document.getElementById("hof-count-val"),
  hofCountInc: document.getElementById("hof-count-inc"),
  hofVerdictInput: document.getElementById("hof-verdict-input"),
  hofCancelBtn: document.getElementById("hof-cancel-btn"),

  // List Picker Modal
  listPickerModal: document.getElementById("list-picker-modal"),
  listPickerClose: document.getElementById("list-picker-close"),
  listPickerGameTitle: document.getElementById("list-picker-game-title"),
  listPickerItems: document.getElementById("list-picker-items"),
  listPickerQuickForm: document.getElementById("list-picker-quick-form"),
  listPickerNewName: document.getElementById("list-picker-new-name"),

  // List Editor Modal
  listEditorModal: document.getElementById("list-editor-modal"),
  listEditorClose: document.getElementById("list-editor-close"),
  listEditorCancel: document.getElementById("list-editor-cancel"),
  listEditorHeading: document.getElementById("list-editor-heading"),
  listEditorForm: document.getElementById("list-editor-form"),
  listEditorName: document.getElementById("list-editor-name"),
  listIconPicker: document.getElementById("list-icon-picker"),
  listColorPicker: document.getElementById("list-color-picker"),
  listEditorSubmit: document.getElementById("list-editor-submit"),

  // Integrate Emulator Modal
  emuIntegrateModal: document.getElementById("emu-integrate-modal"),
  emuIntegrateClose: document.getElementById("emu-integrate-close"),
  emuIntegrateHeading: document.getElementById("emu-integrate-heading"),
  emuIntegrateSub: document.getElementById("emu-integrate-sub"),
  emuPickArchiveBtn: document.getElementById("emu-pick-archive-btn"),
  emuPickExeBtn: document.getElementById("emu-pick-exe-btn"),
  emuOpenDirBtn: document.getElementById("emu-open-dir-btn"),
  emuExtractStatus: document.getElementById("emu-extract-status"),
  emuCandidatesSection: document.getElementById("emu-candidates-section"),
  emuCandidatesList: document.getElementById("emu-candidates-list"),
  emuLinkForm: document.getElementById("emu-link-form"),
  emuLinkName: document.getElementById("emu-link-name"),
  emuLinkExePreview: document.getElementById("emu-link-exe-preview"),
  emuLinkArgs: document.getElementById("emu-link-args"),
  emuLinkFsArgs: document.getElementById("emu-link-fs-args"),
  emuLinkCancel: document.getElementById("emu-link-cancel"),
  emuLinkSubmit: document.getElementById("emu-link-submit"),

  // Create Console Modal
  createConsoleModal: document.getElementById("create-console-modal"),
  createConsoleClose: document.getElementById("create-console-close"),
  createConsoleCancel: document.getElementById("create-console-cancel"),
  createConsoleForm: document.getElementById("create-console-form"),
  consolePresetsGrid: document.getElementById("console-presets-grid"),
  customConsoleFields: document.getElementById("custom-console-fields"),
  customConsoleName: document.getElementById("custom-console-name"),
  customConsoleColors: document.getElementById("custom-console-colors"),
  createConsoleSubmit: document.getElementById("create-console-submit"),

  // Appearance Modal
  appearanceModal: document.getElementById("appearance-modal"),
  appearanceClose: document.getElementById("appearance-close"),
  themePickerGrid: document.getElementById("theme-picker-grid"),
  colorPickerGrid: document.getElementById("color-picker-grid"),
  cardSizePicker: document.getElementById("card-size-picker"),
  soundProfilePicker: document.getElementById("sound-profile-picker"),
  soundVolumeField: document.getElementById("sound-volume-field"),
  soundVolumeSlider: document.getElementById("sound-volume-slider"),
  soundVolumeValue: document.getElementById("sound-volume-value"),
  soundTestBtn: document.getElementById("sound-test-btn"),

  // Screenshot Lightbox
  shotLightbox: document.getElementById("shot-lightbox"),
  shotLightboxClose: document.getElementById("shot-lightbox-close"),
  shotLightboxPrev: document.getElementById("shot-lightbox-prev"),
  shotLightboxNext: document.getElementById("shot-lightbox-next"),
  shotLightboxImg: document.getElementById("shot-lightbox-img"),
  shotLightboxMeta: document.getElementById("shot-lightbox-meta"),
  shotLightboxBanner: document.getElementById("shot-lightbox-banner"),
  shotLightboxDelete: document.getElementById("shot-lightbox-delete"),

  toastContainer: document.getElementById("toast-container"),
};

// Populated by main.js to break circular dependencies between views and modals
// Themes add their own effects to the two lists; each one checks if its theme is on
// Themes hook in here: launchEffects, rouletteEffects, transition, heroGame, renderMap
export const nav = { launchEffects: [], rouletteEffects: [] };
