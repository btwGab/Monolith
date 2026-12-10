/* Monolith Bespoke Vector Icon Library
 * Crisp geometric SVG assets replacing all system emojis across the UI.
 * Inherits currentColor automatically to match all themes (Graphite, OLED, Steam, Retro).
 */
(() => {
  const SVG_ATTRS =
    'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

  const ICONS = {
    trophy:
      '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    "trophy-filled":
      '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" stroke="currentColor" fill="none"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" stroke="currentColor" fill="none"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" fill="currentColor" stroke="currentColor"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22h10c0-1.76-.85-3.25-2.03-3.79-.5-.23-.97-.66-.97-1.21v-2.34" fill="currentColor" stroke="currentColor"/>',
    dice:
      '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>',
    chart:
      '<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6" rx="0.8"/><rect x="12.5" y="7" width="3" height="11" rx="0.8"/><rect x="18" y="10" width="3" height="8" rx="0.8"/>',
    calendar:
      '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    "calendar-days":
      '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><rect x="7" y="13.5" width="2.5" height="2.5" rx="0.4" fill="currentColor" stroke="none"/><rect x="11" y="13.5" width="2.5" height="2.5" rx="0.4" fill="currentColor" stroke="none"/><rect x="15" y="13.5" width="2.5" height="2.5" rx="0.4" fill="currentColor" stroke="none"/>',
    clock:
      '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
    flame:
      '<path d="M12 22c4.2 0 7-2.9 7-7 0-3.1-1.9-5.9-3.6-7.8-.4-.5-1.2-.2-1.2.4 0 1.4-.5 2.5-1.4 3.1-.3-3.1-1.7-5.8-4.1-7.8-.5-.4-1.3 0-1.2.7.2 2.4-.5 4.2-1.7 5.7C4.7 10.7 4 12.6 4 15c0 4.1 3.2 7 8 7z"/>',
    gamepad:
      '<path d="M6 11h4M8 9v4"/><circle cx="15.5" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="17.5" cy="12" r="1" fill="currentColor" stroke="none"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.69 6.21A3 3 0 0 0 5 18a3 3 0 0 0 2.53-1.4l1.15-1.8a2 2 0 0 1 1.69-.93h3.26a2 2 0 0 1 1.69.93l1.15 1.8A3 3 0 0 0 19 18a3 3 0 0 0 2.988-3.2l-.69-6.21A4 4 0 0 0 17.32 5Z"/>',
    joystick:
      '<path d="M21 17a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2Z"/><path d="M6 15v-2"/><path d="M12 15V9"/><circle cx="12" cy="6" r="3"/>',
    folder:
      '<path d="M3 7a2 2 0 0 1 2-2h4.2a2 2 0 0 1 1.5.7l1.3 1.6a2 2 0 0 0 1.5.7H19a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    "folder-open":
      '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1H5.5a2 2 0 0 0-1.9 1.4L3 14V7Z"/><path d="M3.6 11.4A2 2 0 0 1 5.5 10H21l-1.9 7.5A2 2 0 0 1 17.2 19H5a2 2 0 0 1-2-2l.6-5.6Z"/>',
    package:
      '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
    file:
      '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/>',
    settings:
      '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    image:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-4.5-4.5a2 2 0 0 0-2.8 0L5 19"/>',
    search:
      '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    import:
      '<path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
    save:
      '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    edit:
      '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    volume:
      '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    alert:
      '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    check:
      '<polyline points="20 6 9 17 4 12"/>',
    close:
      '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    star:
      '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    "star-filled":
      '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="currentColor"/>',
    play:
      '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
    heart:
      '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    pin:
      '<line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>',
    gem:
      '<polygon points="6 3 18 3 22 9 12 22 2 9 6 3"/><polyline points="12 22 8 9 12 3 16 9 12 22"/><line x1="2" y1="9" x2="22" y2="9"/>',
    bolt:
      '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  };

  // Seamless compatibility mapping from any legacy emoji/symbol saved in state.json
  const LEGACY_ICON_MAP = {
    "★": "star",
    "✓": "check",
    "▶": "play",
    "♥": "heart",
    "🏆": "trophy",
    "🔥": "flame",
    "🎮": "gamepad",
    "📌": "pin",
    "💎": "gem",
    "⚡": "bolt",
    "◈": "gem",
  };

  function uiIcon(name, extraClass = "") {
    const body = ICONS[name] || ICONS.gem;
    const cls = extraClass ? `ui-icon ${extraClass}` : "ui-icon";
    return `<svg class="${cls}" ${SVG_ATTRS}>${body}</svg>`;
  }

  function normalizeListIconKey(raw) {
    if (!raw) return "gem";
    const s = String(raw).trim();
    if (ICONS[s]) return s;
    if (LEGACY_ICON_MAP[s]) return LEGACY_ICON_MAP[s];
    return "gem";
  }

  function renderListIcon(raw, extraClass = "") {
    return uiIcon(normalizeListIconKey(raw), extraClass);
  }

  function renderStarsSvg(rating, max = 5) {
    const r = Math.max(0, Math.min(max, Number(rating) || 0));
    let out = '<span class="svg-stars" aria-label="' + r + ' de ' + max + ' estrelas">';
    for (let i = 1; i <= max; i++) {
      out += uiIcon(i <= r ? "star-filled" : "star", i <= r ? "svg-star filled" : "svg-star");
    }
    out += "</span>";
    return out;
  }

  window.MONOLITH_ICONS = ICONS;
  window.LIST_ICON_KEYS = [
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
  window.uiIcon = uiIcon;
  window.normalizeListIconKey = normalizeListIconKey;
  window.renderListIcon = renderListIcon;
  window.renderStarsSvg = renderStarsSvg;
})();
