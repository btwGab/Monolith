/* Keyboard navigation shared by the console themes: the arrows, Enter and Esc drive the same
   focus as the controller (gamepad.js). Themes that do not use it keep the browser's behavior. */
import { state, els, nav } from "./state.js";

const DIRECTIONS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

export function wireArrowKeys(isActive) {
  document.addEventListener(
    "keydown",
    (e) => {
      if (!isActive() || e.ctrlKey || e.altKey || e.metaKey) return;
      const pad = window.MonolithPad;
      const typingIn = e.target.matches?.("textarea, select, input:not([type='checkbox'])");
      if (typingIn || !pad || !els.shotLightbox.classList.contains("hidden")) return;
      const overlay = document.querySelector(".modal-backdrop:not(.hidden), .gp-drawer.open");
      const dir = DIRECTIONS[e.key];
      if (dir) {
        e.preventDefault();
        document.activeElement?.blur?.();
        pad.move(dir);
      } else if (e.key === "Enter" && (pad.current() || pad.takes("ok"))) {
        e.preventDefault();
        e.stopPropagation();
        if (!pad.current()) return; // the screen itself used the key
        window.MonolithAudio?.play("select");
        pad.current().click();
      } else if (e.key === "Escape" && !overlay && !(state.mainTab === "library" && state.libraryView === "home")) {
        nav.openLibraryHome();
      }
    },
    true
  );
}
