// ============ UI制御エンジン ============
import { DEFAULT_CONFIG } from './types.js';
import { compositionRoot } from './app/composition-root.js';
import { getSgfTextarea } from './utils/dom-elements.js';
/** 自動プロファイル判定でスマートフォンと判定する window.innerWidth の上限 (px) */
const PHONE_BREAKPOINT = 640;
/** 自動プロファイル判定でタブレットと判定する window.innerWidth の上限 (px) */
const TABLET_BREAKPOINT = 1024;
export class UIController {
    constructor(state, elements, app) {
        this.state = state;
        this.elements = elements;
        this.app = app !== null && app !== void 0 ? app : compositionRoot(state, elements);
        this.app.eventBus.onSgfApplied((sgfText) => this.syncSgfTextarea(sgfText));
    }
    syncSgfTextarea(text) {
        const sgfTextarea = getSgfTextarea();
        if (sgfTextarea) {
            sgfTextarea.value = text;
        }
    }
    initialize() {
        const { controllers, store, eventBus, renderer, sgfService, preferences } = this.app;
        controllers.board.initialize();
        controllers.toolbar.initialize();
        controllers.feature.initialize();
        controllers.file.initialize();
        controllers.settings.initialize();
        this.applyPreferences();
        preferences.onChange(() => {
            this.applyPreferences();
            eventBus.emitUIUpdate();
        });
        this.initResizeEvents();
        store.initBoard(DEFAULT_CONFIG.DEFAULT_BOARD_SIZE);
        setTimeout(() => {
            renderer.updateBoardSize();
            eventBus.emitUIUpdate();
        }, 100);
        eventBus.emitUIUpdate();
        eventBus.emitAnswerButtonUpdate();
        store.historyManager.clear();
        const urlResult = sgfService.loadFromURL();
        if (urlResult) {
            const applyResult = sgfService.apply(urlResult);
            renderer.updateBoardSize();
            eventBus.emitUIUpdate();
            eventBus.emitSgfApplied(applyResult.sgfText);
            eventBus.emitAnswerButtonUpdate();
            controllers.file.syncHeaderEditor();
            renderer.showMessage(`URL からSGF読み込み完了 (${urlResult.moves.length}手)`);
        }
        else if (new URLSearchParams(window.location.search).has('sgf')) {
            // URL に ?sgf= があるのに読み込めなかった = データが不正。
            // 従来は無言で何も起きなかったため、失敗を明示する。
            renderer.showMessage('URL からのSGF読み込みに失敗しました（データが不正です）');
        }
        // サイズ選択ボタン・配置モードボタンの active クラスは state と
        // 同期させる。初期化時はハードコードせず、ToolbarState に委譲することで
        // SGF 読込・履歴復元時のサイズ/モード変更にも追従できる（2026-08-12 修正）。
        controllers.toolbar.syncSizeButton(store.snapshot.boardSize);
        controllers.toolbar.syncPlayModeButton(store.snapshot.mode);
    }
    initResizeEvents() {
        const { renderer, dropdownManager, preferences } = this.app;
        const handleResize = () => {
            renderer.updateBoardSize();
            setTimeout(() => renderer.render(), 200);
            dropdownManager.repositionActive();
            if (preferences.state.ui.deviceProfile === 'auto') {
                this.applyDeviceProfileClass('auto');
            }
        };
        window.addEventListener('orientationchange', handleResize);
        window.addEventListener('resize', handleResize);
    }
    applyPreferences() {
        const { controllers, renderer, preferences } = this.app;
        const prefs = preferences.state;
        controllers.toolbar.updateFullResetVisibility();
        renderer.updateCapturedStones(prefs.solve.showCapturedStones);
        this.applyDeviceProfileClass(prefs.ui.deviceProfile);
    }
    getEffectiveDeviceProfile(preference) {
        if (preference !== 'auto') {
            return preference;
        }
        const width = window.innerWidth;
        if (width < PHONE_BREAKPOINT)
            return 'phone';
        if (width < TABLET_BREAKPOINT)
            return 'tablet';
        return 'desktop';
    }
    applyDeviceProfileClass(preference) {
        const effectiveProfile = this.getEffectiveDeviceProfile(preference);
        const body = document.body;
        body.classList.remove('device-desktop', 'device-phone', 'device-tablet');
        body.classList.add(`device-${effectiveProfile}`);
    }
}
//# sourceMappingURL=ui-controller.js.map